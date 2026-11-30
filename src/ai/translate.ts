import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  Schema,
  ThinkingLevel,
  type GenerativeModel,
} from "firebase/ai";
import { ai, aiProvider, cloudModel } from "./model";
import { langByCode } from "../config";

export type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];
export type Via = "on_device" | "in_cloud";

export interface Entity {
  name: string;
  type: string;
  note: string;
}
export interface Ref {
  phrase: string;
  refersTo: string;
}

/** Rolling conversation memory, sent inside every single-turn prompt. */
export interface Memory {
  summary: string;
  entities: Entity[];
  recent: { lang: string; text: string }[];
}

/** Result of the fast step: just the translation, streamed. */
export interface Translation {
  translation: string;
  via: Via;
  ms: number; // total time
  firstMs: number; // time to first visible text
}

/** Result of the background step: notes that update the memory. */
export interface Notes {
  resolvedReferences: Ref[];
  newEntities: Entity[];
  summary: string;
  confidence: number;
  via: Via;
}

export const emptyMemory = (): Memory => ({
  summary: "",
  entities: [],
  recent: [],
});

// Translation needs no deliberation: skip "thinking" in the cloud for speed.
const fastCloudConfig = {
  temperature: 0.2,
  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
};

const models = new Map<string, GenerativeModel>();

function cached(key: string, make: () => GenerativeModel) {
  key = `${aiProvider()}:${key}`; // a provider switch gets fresh models
  let m = models.get(key);
  if (!m) {
    m = make();
    models.set(key, m);
  }
  return m;
}

// ---------- Fast step: translation only, streamed ----------

function translatorFor(mode: Mode, from: string, to: string) {
  const cloud = cloudModel();
  return cached(`t:${mode}:${cloud}:${from}:${to}`, () =>
    getGenerativeModel(ai(), {
      mode,
      inCloudParams: { model: cloud, generationConfig: fastCloudConfig },
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: "text", languages: uniq(["en", from]) }],
          expectedOutputs: [{ type: "text", languages: [to] }],
        },
      },
    }),
  );
}

function contextBlock(mem: Memory) {
  const lines: string[] = [];
  if (mem.summary) lines.push(`Conversation so far: ${mem.summary}`);
  if (mem.entities.length) {
    lines.push(
      "Known: " + mem.entities.map((e) => `${e.name} (${e.note})`).join("; "),
    );
  }
  if (mem.recent.length) {
    lines.push(
      "Last messages:\n" +
        mem.recent.map((t) => `- [${langByCode(t.lang).name}] ${t.text}`).join("\n"),
    );
  }
  return lines.join("\n");
}

function translatePrompt(text: string, from: string, to: string, mem: Memory) {
  const fromName = langByCode(from).name;
  const toName = langByCode(to).name;
  const ctx = contextBlock(mem);
  return `Translate the message from ${fromName} to ${toName} for a face-to-face conversation. Use the context to get pronouns, names and references right. Reply with only the ${toName} translation, nothing else.
${ctx ? `\n${ctx}\n` : ""}
Message: ${text}`;
}

/** Streams the translation; onText gets the full text so far. */
export async function translateFast(
  text: string,
  from: string,
  to: string,
  mem: Memory,
  mode: Mode,
  onText: (soFar: string) => void,
): Promise<Translation> {
  const start = performance.now();
  let firstMs = 0;
  let soFar = "";
  const result = await translatorFor(mode, from, to).generateContentStream(
    translatePrompt(text, from, to, mem),
  );
  for await (const chunk of result.stream) {
    const piece = chunk.text();
    if (!piece) continue;
    if (!firstMs) firstMs = Math.round(performance.now() - start);
    soFar += piece;
    onText(cleanup(soFar));
  }
  const response = await result.response;
  return {
    translation: cleanup(soFar),
    via:
      response.inferenceSource === InferenceSource.ON_DEVICE
        ? "on_device"
        : "in_cloud",
    ms: Math.round(performance.now() - start),
    firstMs: firstMs || Math.round(performance.now() - start),
  };
}

/** Strips wrappers small models sometimes add ("Translation:", quotes). */
function cleanup(s: string) {
  return s
    .trim()
    .replace(/^(translation|traducción|traduction|übersetzung)\s*:\s*/i, "")
    .replace(/^["“«](.*)["”»]$/s, "$1")
    .trim();
}

// ---------- Background step: memory notes (structured JSON) ----------

const cloudNotesSchema = Schema.object({
  properties: {
    resolvedReferences: Schema.array({
      items: Schema.object({
        properties: { phrase: Schema.string(), refersTo: Schema.string() },
      }),
    }),
    newEntities: Schema.array({
      items: Schema.object({
        properties: {
          name: Schema.string(),
          type: Schema.string(),
          note: Schema.string(),
        },
      }),
    }),
    summary: Schema.string(),
    confidence: Schema.number(),
  },
});

const str = { type: "string" };
const deviceNotesSchema = {
  type: "object",
  properties: {
    resolvedReferences: {
      type: "array",
      items: {
        type: "object",
        properties: { phrase: str, refersTo: str },
        required: ["phrase", "refersTo"],
      },
    },
    newEntities: {
      type: "array",
      items: {
        type: "object",
        properties: { name: str, type: str, note: str },
        required: ["name", "type", "note"],
      },
    },
    summary: str,
    confidence: { type: "number" },
  },
  required: ["resolvedReferences", "newEntities", "summary", "confidence"],
};

// Chrome's prompt() accepts an AbortSignal in its options. The SDK passes this
// object through to Chrome on every on-device call, so we keep a reference and
// set .signal per call to be able to cancel a running notes request.
const notesPromptOptions = new Map<string, { responseConstraint: object; signal?: AbortSignal }>();

function notetakerFor(mode: Mode, from: string, to: string) {
  const cloud = cloudModel();
  const key = `n:${mode}:${cloud}:${from}:${to}`;
  if (!notesPromptOptions.has(key)) {
    notesPromptOptions.set(key, { responseConstraint: deviceNotesSchema });
  }
  const promptOptions = notesPromptOptions.get(key)!;
  const model = cached(key, () =>
    getGenerativeModel(ai(), {
      mode,
      inCloudParams: {
        model: cloud,
        generationConfig: {
          ...fastCloudConfig,
          responseMimeType: "application/json",
          responseSchema: cloudNotesSchema,
        },
      },
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: "text", languages: uniq(["en", from, to]) }],
          expectedOutputs: [{ type: "text", languages: ["en"] }],
        },
        promptOptions,
      },
    }),
  );
  return { model, promptOptions };
}

export interface NoteTurn {
  text: string;
  translation: string;
  from: string;
  to: string;
}

/**
 * Updates the conversation notes for one or more finished turns. Runs off the
 * critical path; pass a signal so a new translation can cancel it and go first.
 */
export async function takeNotes(
  turns: NoteTurn[],
  mem: Memory,
  mode: Mode,
  signal?: AbortSignal,
): Promise<Notes> {
  const last = turns[turns.length - 1];
  const messages = turns
    .map(
      (t) =>
        `Message (${langByCode(t.from).name}): ${t.text}\nTranslation (${langByCode(t.to).name}): ${t.translation}`,
    )
    .join("\n\n");
  const entities = mem.entities.length
    ? mem.entities.map((e) => `- ${e.name} (${e.type}): ${e.note}`).join("\n")
    : "(none yet)";
  const prompt = `You keep notes for a live interpreter. Read the newest message(s) and translation(s), then answer in JSON (all notes in English):
- resolvedReferences: words in the newest message(s) that point to something said earlier (like "it", "she", "there") and what each refers to. Empty if none.
- newEntities: people, objects or places first mentioned in the newest message(s), with type and a short note. Empty if none.
- summary: updated summary of the whole conversation, at most 50 words.
- confidence: number from 0 to 1, how accurate the last translation is.

Summary so far: ${mem.summary || "(start of conversation)"}
Known people and things:
${entities}

${messages}`;

  // Same language pair either way round, so one model per pair is enough.
  const { model, promptOptions } = notetakerFor(mode, last.from, last.to);
  promptOptions.signal = signal; // on-device cancel
  let result;
  try {
    result = await model.generateContent(prompt, { signal }); // cloud cancel
  } finally {
    promptOptions.signal = undefined;
  }
  const via: Via =
    result.response.inferenceSource === InferenceSource.ON_DEVICE
      ? "on_device"
      : "in_cloud";
  try {
    const json = JSON.parse(result.response.text()) as Partial<Notes>;
    return {
      resolvedReferences: json.resolvedReferences ?? [],
      newEntities: json.newEntities ?? [],
      summary: json.summary ?? mem.summary,
      confidence: clamp(Number(json.confidence ?? 1)),
      via,
    };
  } catch {
    return { resolvedReferences: [], newEntities: [], summary: mem.summary, confidence: 1, via };
  }
}

// ---------- Memory helpers ----------

/** Adds a turn to the recent list right away (keeps the last 3). */
export const addRecent = (mem: Memory, lang: string, text: string): Memory => ({
  ...mem,
  recent: [...mem.recent, { lang, text }].slice(-3),
});

/** Folds background notes into the memory. */
export function applyNotes(mem: Memory, n: Notes): Memory {
  const entities = [...mem.entities];
  for (const e of n.newEntities) {
    if (!e.name) continue;
    const i = entities.findIndex(
      (x) => x.name.toLowerCase() === e.name.toLowerCase(),
    );
    if (i >= 0) entities[i] = e;
    else entities.push(e);
  }
  return {
    ...mem,
    summary: n.summary || mem.summary,
    entities: entities.slice(-12),
  };
}

const uniq = (xs: string[]) => [...new Set(xs)];
const clamp = (n: number) =>
  Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;

/**
 * Loads Gemini Nano into memory for a language pair before the first real turn,
 * so the first translation doesn't pay the model-load cost. On-device only.
 */
export async function warmUp(from: string, to: string) {
  try {
    await translatorFor(InferenceMode.ONLY_ON_DEVICE, from, to).generateContent(
      translatePrompt("Hello", from, to, emptyMemory()),
    );
  } catch (err) {
    console.debug("Warm-up skipped", err);
  }
}
