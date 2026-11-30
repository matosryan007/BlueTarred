import "./style.css";
import { InferenceMode } from "firebase/ai";
import { LANGS, langByCode } from "./config";
import {
  confidenceThreshold,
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
  type Notes,
  type Translation,
} from "./ai/translate";
import { Voice } from "./ai/voice";
import { canListen, Listener } from "./speech";

type Side = "A" | "B";
type InputMode = "talk" | "text";
const other = (s: Side): Side => (s === "A" ? "B" : "A");

function savedMode(s: Side): InputMode {
  if (!canListen) return "text";
  return localStorage.getItem(`inputMode${s}`) === "text" ? "text" : "talk";
}

const state = {
  lang: { A: "en", B: "es" } as Record<Side, string>,
  active: null as Side | null, // who is talking right now
  busy: false, // a turn is being translated
  mode: { A: savedMode("A"), B: savedMode("B") } as Record<Side, InputMode>,
  memory: emptyMemory() as Memory,
  cloudConsent: false,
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
  s: Side;
  turn: NoteTurn;
  t: Translation;
  mode: Mode;
  bubble: HTMLElement;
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
    warmCurrentPair();
  });

  // Talk / Text switch
  for (const opt of sideEl(s).querySelectorAll<HTMLButtonElement>(".mode-opt")) {
    if (opt.dataset.mode === "talk" && !canListen) {
      opt.disabled = true;
      opt.title = "Speech input isn't available in this browser";
    }
    opt.addEventListener("click", () => setMode(s, opt.dataset.mode as InputMode));
  }

  // The whole side is the control: tap to talk / tap when done, or focus the text box.
  const side = sideEl(s);
  side.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("select, button, input, form, a, .mode")) return;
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
    if (!text || state.busy || state.active) return;
    input.value = "";
    void handleTurn(s, text);
  });
}

function setMode(s: Side, mode: InputMode) {
  if (state.active === s) return; // finish talking first
  state.mode[s] = mode;
  localStorage.setItem(`inputMode${s}`, mode);
  render();
  if (mode === "text") q<HTMLInputElement>(s, ".typebox input").focus();
}

function activateSide(s: Side) {
  if (state.mode[s] === "text") {
    q<HTMLInputElement>(s, ".typebox input").focus();
  } else {
    void onTalk(s);
  }
}

/** Language menus mark which languages run on-device (⚡) vs cloud (☁️). */
function fillLanguageMenus() {
  const onDevice = deviceLanguages();
  for (const s of ["A", "B"] as Side[]) {
    const select = q<HTMLSelectElement>(s, ".lang");
    select.replaceChildren(
      ...LANGS.map(
        (l) => new Option(`${l.name} ${onDevice.has(l.code) ? "⚡" : "☁️"}`, l.code),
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
  const bubble = addBubble(other(s), "theirs pending", "Translating…");

  try {
    if (from === to) {
      fillBubble(bubble, text, text, null);
      return;
    }
    const mode = await chooseMode(from, to);
    if (!mode) {
      fillBubble(bubble, "Not translated (cloud not allowed).", text, null);
      return;
    }

    // Fast step: stream the translation straight into the bubble.
    const t = await translateFast(text, from, to, state.memory, mode, (soFar) =>
      streamInto(bubble, soFar),
    );
    state.memory = addRecent(state.memory, from, text);
    fillBubble(bubble, t.translation, text, t);
    void speakTo(other(s), t.translation, to);

    // Background step: memory notes + confidence. Doesn't block the next turn.
    pendingNotes.push({ s, turn: { text, translation: t.translation, from, to }, t, mode, bubble, gen: memoryGen });
  } catch (err) {
    console.error(err);
    fillBubble(bubble, `Error: ${(err as Error).message}`, text, null);
  } finally {
    state.busy = false;
    render();
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(reset, IDLE_CLEAR_MS);
    scheduleNotes();
  }
}

async function speakTo(listener: Side, text: string, lang: string) {
  const spoken = await voice.say(text, langByCode(lang).speech, ttsVoice(listener));
  if (!spoken) {
    q<HTMLElement>(listener, ".live").textContent = !navigator.onLine
      ? "Offline: the translation is shown but not spoken."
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
    renderMemory(notes);
    addChips(last.bubble, notes);
    if (last.t.via === "on_device" && notes.confidence < confidenceThreshold()) {
      offerRecheck(last.s, last.turn.text, last.turn.from, last.turn.to, notes.confidence, last.bubble);
    }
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

/** Low on-device confidence: a button to re-run this turn in the cloud. */
function offerRecheck(
  s: Side,
  text: string,
  from: string,
  to: string,
  confidence: number,
  bubble: HTMLElement,
) {
  const pct = Math.round(confidence * 100);
  const btn = el("button", "small ghost recheck", `Only ${pct}% sure · re-check ☁️`);
  bubble.querySelector(".meta")?.append(btn);
  btn.addEventListener("click", async () => {
    if (
      !(await askConsent(
        `The on-device model is only ${pct}% sure of this translation. Re-check it with the cloud model?`,
      ))
    ) {
      return;
    }
    btn.remove();
    const t = await translateFast(
      text,
      from,
      to,
      state.memory,
      InferenceMode.ONLY_IN_CLOUD,
      (soFar) => streamInto(bubble, soFar),
    );
    fillBubble(bubble, t.translation, text, t, true);
    void speakTo(other(s), t.translation, to);
  });
}

/** Hybrid routing: on-device when possible, cloud only with consent. */
async function chooseMode(from: string, to: string): Promise<Mode | null> {
  const onDevice = deviceLanguages();
  const pairOnDevice = onDevice.has(from) && onDevice.has(to);
  // Availability is cached once Nano is ready; re-check only until then.
  if (state.device !== "available") state.device = await deviceStatus();
  if (pairOnDevice && state.device === "available") {
    return InferenceMode.PREFER_ON_DEVICE;
  }
  const reason = !pairOnDevice
    ? `${[from, to].filter((c) => !onDevice.has(c)).map((c) => langByCode(c).name).join(" and ")} isn't available on-device yet.`
    : "The on-device model isn't ready on this device.";
  return (await askConsent(reason)) ? InferenceMode.ONLY_IN_CLOUD : null;
}

async function askConsent(reason: string): Promise<boolean> {
  if (state.cloudConsent) return true;
  const dialog = byId<HTMLDialogElement>("consent");
  byId<HTMLElement>("consent-reason").textContent = reason;
  dialog.showModal();
  await new Promise((r) => dialog.addEventListener("close", r, { once: true }));
  state.cloudConsent = dialog.returnValue === "yes";
  render();
  return state.cloudConsent;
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

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function fillBubble(
  b: HTMLElement,
  translation: string,
  original: string,
  t: Translation | null,
  rechecked = false,
) {
  b.classList.remove("pending", "streaming");
  b.replaceChildren(el("div", "text", translation));
  if (t) b.append(el("div", "original", original));
  const meta = el("div", "meta");
  if (t) {
    const where =
      t.via === "on_device" ? "⚡ on-device" : `☁️ cloud${rechecked ? " (re-checked)" : ""}`;
    const badge = el("span", `badge ${t.via}`, `${where} · ${secs(t.ms)}`);
    badge.title = `First words after ${secs(t.firstMs)}, done after ${secs(t.ms)}`;
    meta.append(badge);
  }
  b.append(meta);
  const feed = b.parentElement!;
  feed.scrollTop = feed.scrollHeight;
}

function addChips(b: HTMLElement, n: Notes) {
  const meta = b.querySelector(".meta");
  if (!meta) return;
  for (const ref of n.resolvedReferences) {
    meta.append(el("span", "chip", `${ref.phrase} → ${ref.refersTo}`));
  }
}

function renderMemory(last: Notes) {
  byId<HTMLElement>("mem-summary").textContent =
    state.memory.summary || "Start talking…";
  const ents = byId<HTMLElement>("mem-entities");
  ents.replaceChildren(
    ...state.memory.entities.map((e) => {
      const li = el("li");
      li.append(el("b", "", e.name), ` (${e.type}) ${e.note}`);
      return li;
    }),
  );
  const refs = byId<HTMLElement>("mem-refs");
  refs.replaceChildren(
    ...(last.resolvedReferences.length
      ? last.resolvedReferences.map((r) => el("li", "", `“${r.phrase}” → ${r.refersTo}`))
      : [el("li", "muted", "nothing to resolve")]),
  );
}

function render() {
  for (const s of ["A", "B"] as Side[]) {
    const talking = state.active === s;
    const blocked = state.busy || (state.active !== null && !talking);
    const mode = state.mode[s];
    const side = sideEl(s);
    side.classList.toggle("talking", talking);
    side.classList.toggle("waiting", blocked);
    side.classList.toggle("mode-talk", mode === "talk");
    side.classList.toggle("mode-text", mode === "text");
    // In talk mode the whole side acts as one big button.
    side.tabIndex = mode === "talk" && !blocked ? 0 : -1;
    side.setAttribute("role", mode === "talk" ? "button" : "region");

    for (const opt of side.querySelectorAll<HTMLButtonElement>(".mode-opt")) {
      opt.setAttribute("aria-pressed", String(opt.dataset.mode === mode));
    }
    side.querySelector<HTMLElement>(".mode")!.classList.toggle("locked", talking);

    q<HTMLFormElement>(s, ".typebox").hidden = mode !== "text";
    q<HTMLInputElement>(s, ".typebox input").disabled = blocked;

    q<HTMLElement>(s, ".prompt").textContent =
      mode === "text"
        ? ""
        : talking
          ? "⏹ Tap when done"
          : state.busy
            ? "Translating…"
            : blocked
              ? "Waiting for the other side…"
              : "🎙️ Tap to talk";

    q<HTMLSelectElement>(s, ".lang").disabled = state.active !== null || state.busy;
  }
  byId<HTMLElement>("consent-state").hidden = !state.cloudConsent;
}

function reset() {
  if (state.active || state.busy) return;
  window.clearTimeout(idleTimer);
  voice.stop();
  state.memory = emptyMemory();
  state.cloudConsent = false;
  for (const s of ["A", "B"] as Side[]) {
    q<HTMLElement>(s, ".feed").replaceChildren();
    q<HTMLElement>(s, ".live").textContent = "";
  }
  byId<HTMLElement>("mem-summary").textContent = "Start talking…";
  byId<HTMLElement>("mem-entities").replaceChildren();
  byId<HTMLElement>("mem-refs").replaceChildren();
  memoryGen++; // late background notes from the old conversation are dropped
  pendingNotes = [];
  pauseNotes();
  render();
}

// ---------- On-device model status ----------
const STATUS_TEXT: Record<DeviceStatus, string> = {
  available: "ready ⚡",
  downloadable: "not downloaded",
  downloading: "downloading…",
  unavailable: "not available",
  unsupported: "not supported (cloud only)",
};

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
  byId<HTMLElement>("device-status").textContent = STATUS_TEXT[state.device];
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
  pill.textContent = `⚙️ Live update: ${keys.join(", ")}`;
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
