import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  Schema,
  type GenerativeModel,
} from "firebase/ai";
import { ai, cloudModel } from "./model";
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

export interface Translation {
  translation: string;
  resolvedReferences: Ref[];
  newEntities: Entity[];
  summary: string;
  confidence: number;
  via: Via;
  ms: number;
}

export const emptyMemory = (): Memory => ({
  summary: "",
  entities: [],
  recent: [],
});

// Same response shape for both backends: Schema for cloud Gemini,
// plain JSON Schema for Chrome's on-device responseConstraint.
const cloudSchema = Schema.object({
  properties: {
    translation: Schema.string(),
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
const deviceSchema = {
  type: "object",
  properties: {
    translation: str,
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
  required: [
    "translation",
    "resolvedReferences",
    "newEntities",
    "summary",
    "confidence",
  ],
};

const models = new Map<string, GenerativeModel>();

function modelFor(mode: Mode, from: string, to: string): GenerativeModel {
  const cloud = cloudModel();
  const key = `${mode}:${cloud}:${from}:${to}`;
  let model = models.get(key);
  if (!model) {
    model = getGenerativeModel(ai, {
      mode,
      inCloudParams: {
        model: cloud,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: cloudSchema,
          temperature: 0.2,
        },
      },
      onDeviceParams: {
        // Declare exactly the languages in play; instructions are English.
        createOptions: {
          expectedInputs: [{ type: "text", languages: uniq(["en", from]) }],
          expectedOutputs: [{ type: "text", languages: uniq(["en", to]) }],
        },
        promptOptions: { responseConstraint: deviceSchema },
      },
    });
    models.set(key, model);
  }
  return model;
}

function buildPrompt(text: string, from: string, to: string, mem: Memory) {
  const fromName = langByCode(from).name;
  const toName = langByCode(to).name;
  const entities = mem.entities.length
    ? mem.entities.map((e) => `- ${e.name} (${e.type}): ${e.note}`).join("\n")
    : "(none yet)";
  const recent = mem.recent.length
    ? mem.recent
        .map((t) => `[${langByCode(t.lang).name}] "${t.text}"`)
        .join("\n")
    : "(none yet)";

  return `You are a live interpreter between two people in a face-to-face conversation.
Translate the NEW MESSAGE from ${fromName} into ${toName}. Use the conversation context to resolve pronouns, names and references so the translation is natural and unambiguous.

Conversation summary: ${mem.summary || "(start of conversation)"}
Known people and things:
${entities}
Recent messages:
${recent}

NEW MESSAGE (${fromName}): "${text}"

Answer in JSON:
- translation: only the ${toName} translation of the new message.
- resolvedReferences: words in the new message that point to something said earlier (like "it", "she", "there"), each with what it refers to, in English. Empty if none.
- newEntities: people, objects or places first mentioned in the new message, with type and a short English note. Empty if none.
- summary: updated summary of the whole conversation in English, at most 50 words.
- confidence: number from 0 to 1, how sure you are the translation is accurate.`;
}

/** Translates one turn with the given inference mode. */
export async function translateTurn(
  text: string,
  from: string,
  to: string,
  mem: Memory,
  mode: Mode,
): Promise<Translation> {
  const start = performance.now();
  const result = await modelFor(mode, from, to).generateContent(
    buildPrompt(text, from, to, mem),
  );
  const ms = Math.round(performance.now() - start);
  const via: Via =
    result.response.inferenceSource === InferenceSource.ON_DEVICE
      ? "on_device"
      : "in_cloud";
  const raw = result.response.text();

  try {
    const json = JSON.parse(raw) as Partial<Translation>;
    return {
      translation: String(json.translation ?? "").trim(),
      resolvedReferences: json.resolvedReferences ?? [],
      newEntities: json.newEntities ?? [],
      summary: json.summary ?? mem.summary,
      confidence: clamp(Number(json.confidence ?? 0.5)),
      via,
      ms,
    };
  } catch {
    // Model ignored the schema: treat the whole reply as the translation.
    return {
      translation: raw.trim(),
      resolvedReferences: [],
      newEntities: [],
      summary: mem.summary,
      confidence: 0.5,
      via,
      ms,
    };
  }
}

/** Folds a finished turn into the memory (keeps the last 3 messages). */
export function remember(
  mem: Memory,
  lang: string,
  text: string,
  t: Translation,
): Memory {
  const entities = [...mem.entities];
  for (const e of t.newEntities) {
    if (!e.name) continue;
    const i = entities.findIndex(
      (x) => x.name.toLowerCase() === e.name.toLowerCase(),
    );
    if (i >= 0) entities[i] = e;
    else entities.push(e);
  }
  return {
    summary: t.summary || mem.summary,
    entities: entities.slice(-12),
    recent: [...mem.recent, { lang, text }].slice(-3),
  };
}

const uniq = (xs: string[]) => [...new Set(xs)];
const clamp = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5);
