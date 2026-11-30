import "./style.css";
import { InferenceMode } from "firebase/ai";
import { LANGS, langByCode } from "./config";
import {
  deviceLanguages,
  initRemoteConfig,
  ttsVoice,
} from "./remoteConfig";
import { deviceStatus, initDevice, type DeviceStatus } from "./ai/device";
import {
  addRecent,
  applyNotes,
  emptyMemory,
  takeNotes,
  translateFast,
  warmUp,
  type NoteTurn,
  type Memory,
  type Mode,
} from "./ai/translate";
import { Voice } from "./ai/voice";
import { canListen, Listener } from "./speech";

type Side = "A" | "B";
const other = (s: Side): Side => (s === "A" ? "B" : "A");

const state = {
  lang: { A: "", B: "" } as Record<Side, string>, // "" = "Select language"
  active: null as Side | null, // who is talking right now
  busy: false, // a turn is being translated
  memory: emptyMemory() as Memory,
  device: "unsupported" as DeviceStatus,
};

// No history: the conversation clears itself after this much silence
// (a new person has probably walked up), or with the ↺ button.
const IDLE_CLEAR_MS = 5 * 60_000;
let idleTimer = 0;
let memoryGen = 0; // bumps on clear, so late background notes are dropped

const listener = new Listener();
const voice = new Voice();

// Background memory notes share Gemini Nano with translations. A translation
// always goes first: notes wait until the screen is idle, finished turns are
// batched into one notes call, and a running notes call is cancelled (and
// retried later) when someone starts a new turn.
interface PendingNote {
  turn: NoteTurn;
  mode: Mode;
  gen: number;
}
let pendingNotes: PendingNote[] = [];
let notesAbort: AbortController | null = null;
let notesTimer = 0;
const NOTES_IDLE_MS = 700;

// ---------- DOM helpers ----------
const byId = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const sideEl = (s: Side) =>
  document.querySelector<HTMLElement>(`.side[data-side="${s}"]`)!;
const q = <T extends HTMLElement>(s: Side, sel: string) =>
  sideEl(s).querySelector(sel) as T;

function el(tag: string, cls = "", text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// ---------- Setup ----------
for (const s of ["A", "B"] as Side[]) {
  const select = q<HTMLSelectElement>(s, ".lang");
  select.addEventListener("change", () => {
    state.lang[s] = select.value;
    render();
    warmCurrentPair();
  });

  // The whole side is the talk button (tap to talk / tap when done);
  // the text box at the bottom is always there for typing instead.
  const side = sideEl(s);
  side.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("select, button, input, form, a")) return;
    if (getSelection()?.toString()) return; // user is selecting text
    activateSide(s);
  });
  side.addEventListener("keydown", (e) => {
    if (e.target !== side || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    activateSide(s);
  });

  const form = q<HTMLFormElement>(s, ".typebox");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = form.querySelector("input")!;
    const text = input.value.trim();
    if (!text || state.busy || state.active || !langsChosen()) return;
    input.value = "";
    void handleTurn(s, text);
  });
}

/** Both sides have picked a language (the menus start on "Select language"). */
const langsChosen = () => Boolean(state.lang.A && state.lang.B);

function activateSide(s: Side) {
  if (!langsChosen()) {
    q<HTMLSelectElement>(s, ".lang").focus();
    return;
  }
  if (!canListen) {
    q<HTMLInputElement>(s, ".typebox input").focus(); // no speech input: type instead
  } else {
    void onTalk(s);
  }
}

/** One background mesh layer per language (plus the neutral one) on each side. */
for (const zone of document.querySelectorAll<HTMLElement>(".mesh-zone")) {
  zone.replaceChildren(
    ...["", ...LANGS.map((l) => l.code)].map((code) => {
      const layer = el("div", "mesh-layer");
      layer.dataset.lang = code;
      return layer;
    }),
  );
}

/** Shows the chosen language's flag mesh and accent colours on that side. */
function paintLanguage(s: Side) {
  const code = state.lang[s];
  sideEl(s).dataset.lang = code;
  for (const layer of document.querySelectorAll<HTMLElement>(`.mesh-zone[data-side="${s}"] .mesh-layer`)) {
    layer.classList.toggle("active", layer.dataset.lang === code);
  }
}

/** Language menus mark the languages that run in the cloud (not on-device). */
function fillLanguageMenus() {
  const onDevice = deviceLanguages();
  for (const s of ["A", "B"] as Side[]) {
    const select = q<HTMLSelectElement>(s, ".lang");
    const placeholder = new Option("Select language", "");
    placeholder.disabled = true;
    select.replaceChildren(
      placeholder,
      ...LANGS.map(
        (l) => new Option(onDevice.has(l.code) ? l.name : `${l.name} (cloud)`, l.code),
      ),
    );
    select.value = state.lang[s];
  }
}

byId<HTMLButtonElement>("clear-memory").addEventListener("click", reset);
byId<HTMLButtonElement>("init-device").addEventListener("click", enableDevice);


// ---------- Push-to-talk: tap the side to start, tap again when done ----------
async function onTalk(s: Side) {
  if (state.busy) return;
  if (state.active === null) return startTalking(s);
  if (state.active === s) return finishTalking(s);
  // The other side is talking: ignore until they finish.
}

async function startTalking(s: Side) {
  window.clearTimeout(idleTimer);
  voice.unlock(); // inside the click, so audio can play later
  voice.stop();
  state.active = s;
  q<HTMLElement>(s, ".live").textContent = "Listening…";
  render();
  try {
    await listener.start(langByCode(state.lang[s]).speech, (text) => {
      q<HTMLElement>(s, ".live").textContent = text || "Listening…";
    });
  } catch (err) {
    console.error(err);
    endTalking();
    q<HTMLElement>(s, ".live").textContent = "Couldn't start the microphone.";
  }
}

async function finishTalking(s: Side) {
  endTalking();
  const text = await listener.stop();
  q<HTMLElement>(s, ".live").textContent = listener.error
    ? `Speech error: ${listener.error}`
    : "";
  if (text) await handleTurn(s, text);
}

function endTalking() {
  state.active = null;
  render();
}

// ---------- One conversation turn ----------
async function handleTurn(s: Side, text: string) {
  const from = state.lang[s];
  const to = state.lang[other(s)];
  state.busy = true;
  pauseNotes(); // the translation gets Gemini Nano to itself
  render();

  addBubble(s, "mine", text);
  let speech: ReturnType<typeof startSpeech> | null = null;
  const bubble = addBubble(other(s), "theirs pending", "Translating…");

  try {
    if (from === to) {
      fillBubble(bubble, text);
      return;
    }
    const mode = await chooseMode(from, to);
    // Fast step: stream the translation straight into the bubble, and start
    // speaking each sentence as soon as it's complete.
    speech = startSpeech(other(s), to);
    const t = await translateFast(text, from, to, state.memory, mode, (soFar) => {
      streamInto(bubble, soFar);
      speech?.push(soFar);
    });
    state.memory = addRecent(state.memory, from, text);
    fillBubble(bubble, t.translation, t.via);
    console.info(`Translated ${from}→${to} ${t.via === "on_device" ? "on-device" : "in the cloud"} in ${t.ms} ms`);
    void finishSpeech(other(s), speech, t.translation, to);

    // Background step: memory notes (context for later turns). Doesn't block the next turn.
    pendingNotes.push({ turn: { text, translation: t.translation, from, to }, mode, gen: memoryGen });
  } catch (err) {
    console.error(err);
    voice.stop(); // don't keep reading a translation that failed halfway
    fillBubble(bubble, turnErrorText(err));
  } finally {
    state.busy = false;
    render();
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(reset, IDLE_CLEAR_MS);
    scheduleNotes();
  }
}

/** Starts reading a translation to the listener, sentence by sentence, as it streams in. */
function startSpeech(listener: Side, lang: string) {
  const l = langByCode(lang);
  return voice.begin(l.speech, ttsVoice(listener, lang), l.name);
}

/** Speaks whatever is left once the translation is complete; shows a hint if it couldn't. */
async function finishSpeech(
  listener: Side,
  speech: ReturnType<typeof startSpeech> | null,
  text: string,
  lang: string,
) {
  if (!speech) return;
  const spoken = await speech.end(text);
  if (!spoken) {
    q<HTMLElement>(listener, ".live").textContent = !navigator.onLine
      ? `Offline: this device has no ${langByCode(lang).name} voice, so the translation is shown but not spoken.`
      : voice.quotaHit
        ? "Voice limit reached (Gemini TTS daily quota). The translation is shown above."
        : "Couldn't play the voice this time. The translation is above.";
  }
}

function pauseNotes() {
  window.clearTimeout(notesTimer);
  notesAbort?.abort();
}

function scheduleNotes() {
  window.clearTimeout(notesTimer);
  notesTimer = window.setTimeout(runNotes, NOTES_IDLE_MS);
}

async function runNotes() {
  if (notesAbort || state.busy || pendingNotes.length === 0) return;
  const batch = pendingNotes.filter((n) => n.gen === memoryGen);
  pendingNotes = [];
  if (batch.length === 0) return;

  const ctrl = new AbortController();
  notesAbort = ctrl;
  const last = batch[batch.length - 1];
  // Cloud if any turn in the batch was cloud-only; otherwise on-device first.
  const mode = batch.some((n) => n.mode === InferenceMode.ONLY_IN_CLOUD)
    ? InferenceMode.ONLY_IN_CLOUD
    : last.mode;
  try {
    const notes = await takeNotes(batch.map((n) => n.turn), state.memory, mode, ctrl.signal);
    if (last.gen !== memoryGen) return; // cleared while we were working
    state.memory = applyNotes(state.memory, notes);
  } catch (err) {
    if (ctrl.signal.aborted) {
      pendingNotes = batch.concat(pendingNotes); // a translation took priority; retry later
    } else {
      console.warn("Memory notes failed (translation is unaffected)", err);
    }
  } finally {
    notesAbort = null;
    if (!state.busy && pendingNotes.length) scheduleNotes();
  }
}

/**
 * Hybrid routing: on-device when both languages are supported and Gemini Nano
 * is ready; otherwise the cloud. No prompt, so the conversation keeps flowing;
 * where each turn ran is logged to the console.
 */
async function chooseMode(from: string, to: string): Promise<Mode> {
  const onDevice = deviceLanguages();
  const pairOnDevice = onDevice.has(from) && onDevice.has(to);
  // Availability is cached once Nano is ready; re-check only until then.
  if (state.device !== "available") state.device = await deviceStatus();
  const deviceReady = pairOnDevice && state.device === "available";

  if (!navigator.onLine) {
    // Offline: on-device only, never a cloud attempt that can only fail.
    if (deviceReady) return InferenceMode.ONLY_ON_DEVICE;
    throw new NoticeError(offlineNotice(from, to, pairOnDevice));
  }
  return deviceReady ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD;
}

/** An error meant for people, shown as-is instead of "Error: ...". */
class NoticeError extends Error {}

function offlineNotice(from: string, to: string, pairOnDevice: boolean) {
  const offlineLangs = LANGS.filter((l) => deviceLanguages().has(l.code)).map((l) => l.name);
  const list = `${offlineLangs.slice(0, -1).join(", ")} and ${offlineLangs.at(-1)}`;
  if (pairOnDevice) {
    return `Offline, and the on-device model isn't ready on this computer, so this can't be translated without internet.`;
  }
  const cloud = [from, to].filter((c) => !deviceLanguages().has(c)).map((c) => langByCode(c).name);
  return `Offline: ${cloud.join(" and ")} needs an internet connection. Without internet, Hybridge translates ${list}.`;
}

/** Turns a failed turn into a message people understand. */
function turnErrorText(err: unknown) {
  if (err instanceof NoticeError) return err.message;
  const msg = String((err as Error)?.message ?? err);
  if (!navigator.onLine || /failed to fetch|network/i.test(msg)) {
    return "The connection dropped, so this couldn't be translated. Please try again.";
  }
  return `Error: ${msg}`;
}

// ---------- Rendering ----------
function addBubble(s: Side, cls: string, text: string) {
  const b = el("div", `bubble ${cls}`);
  b.append(el("div", "text", text));
  const feed = q<HTMLElement>(s, ".feed");
  feed.append(b);
  feed.scrollTop = feed.scrollHeight;
  return b;
}

function streamInto(b: HTMLElement, soFar: string) {
  b.classList.remove("pending");
  b.classList.add("streaming");
  b.querySelector(".text")!.textContent = soFar;
  const feed = b.parentElement!;
  feed.scrollTop = feed.scrollHeight;
}

/**
 * The translated text, plus a small faded marker of where it ran (on-device or
 * cloud). No timings or notes, so the conversation stays clean.
 */
function fillBubble(b: HTMLElement, translation: string, via?: "on_device" | "in_cloud") {
  b.classList.remove("pending", "streaming");
  b.replaceChildren(el("div", "text", translation));
  if (via) b.append(el("div", `source ${via}`, via === "on_device" ? "On-device" : "Cloud"));
  const feed = b.parentElement!;
  feed.scrollTop = feed.scrollHeight;
}

function render() {
  for (const s of ["A", "B"] as Side[]) {
    const talking = state.active === s;
    const blocked = state.busy || (state.active !== null && !talking) || !langsChosen();
    const side = sideEl(s);
    side.classList.toggle("talking", talking);
    side.classList.toggle("waiting", blocked);
    side.classList.toggle("can-talk", canListen);
    // The whole side acts as one big talk button.
    side.tabIndex = canListen && !blocked ? 0 : -1;
    side.setAttribute("role", canListen ? "button" : "region");

    // Typing is off while anyone is talking or a turn is being translated.
    q<HTMLInputElement>(s, ".typebox input").disabled = blocked || talking;

    q<HTMLElement>(s, ".prompt").textContent = !state.lang[s]
      ? "Select a language"
      : !langsChosen()
        ? "Waiting for the other side to pick a language…"
        : !canListen
        ? `Ready · ${langByCode(state.lang[s]).name}`
        : talking
          ? "Tap when done"
          : state.busy
            ? "Translating…"
            : blocked
              ? "Waiting for the other side…"
              : "Tap to talk";

    q<HTMLSelectElement>(s, ".lang").disabled = state.active !== null || state.busy;
    paintLanguage(s);
  }
}

function reset() {
  if (state.active || state.busy) return;
  window.clearTimeout(idleTimer);
  voice.stop();
  state.memory = emptyMemory();
  for (const s of ["A", "B"] as Side[]) {
    q<HTMLElement>(s, ".feed").replaceChildren();
    q<HTMLElement>(s, ".live").textContent = "";
  }
  memoryGen++; // late background notes from the old conversation are dropped
  pendingNotes = [];
  pauseNotes();
  render();
}

// ---------- On-device model status ----------
// No status text in the top bar; the "Enable on-device model" button only
// appears when Gemini Nano still needs downloading.

/** Preloads Gemini Nano for the selected pair while nobody is talking. */
function warmCurrentPair() {
  const { A, B } = state.lang;
  const onDevice = deviceLanguages();
  if (state.device !== "available" || A === B || !onDevice.has(A) || !onDevice.has(B)) return;
  if (state.busy || state.active) return;
  void warmUp(A, B);
}

async function refreshDevice() {
  state.device = await deviceStatus();
  warmCurrentPair();
  const btn = byId<HTMLButtonElement>("init-device");
  btn.hidden = !(state.device === "downloadable" || state.device === "downloading");
}

async function enableDevice() {
  const btn = byId<HTMLButtonElement>("init-device");
  const progress = byId<HTMLProgressElement>("download-progress");
  btn.disabled = true;
  progress.hidden = false;
  try {
    await initDevice((f) => (progress.value = f));
  } catch (err) {
    console.error(err);
  } finally {
    progress.hidden = true;
    btn.disabled = false;
    await refreshDevice();
  }
}

/** Remote Config changed while the app is running (real-time update). */
function onRemoteConfigChange(keys: string[]) {
  fillLanguageMenus();
  if (keys.includes("device_languages")) warmCurrentPair();
  const pill = byId<HTMLElement>("live-config");
  pill.textContent = `Live update: ${keys.join(", ")}`;
  pill.hidden = false;
  window.clearTimeout(livePillTimer);
  livePillTimer = window.setTimeout(() => (pill.hidden = true), 6000);
  console.info("Remote Config updated live:", keys);
}
let livePillTimer = 0;

fillLanguageMenus();
render();
void refreshDevice();
// Activates values fetched last launch, then fetches for next launch.
void initRemoteConfig(onRemoteConfigChange);
