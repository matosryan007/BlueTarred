import "./style.css";
import { InferenceMode } from "firebase/ai";
import { LANGS, langByCode } from "./config";
import {
  confidenceThreshold,
  deviceLanguages,
  initRemoteConfig,
} from "./remoteConfig";
import { signInWithGoogle, watchUser } from "./auth";
import {
  listConversations,
  newConversationId,
  saveConversation,
  type SavedTurn,
} from "./history";
import { deviceStatus, initDevice, type DeviceStatus } from "./ai/device";
import {
  emptyMemory,
  remember,
  translateTurn,
  type Memory,
  type Mode,
  type Translation,
} from "./ai/translate";
import { canListen, Listener, speak, stopSpeaking } from "./speech";

type Side = "A" | "B";
const other = (s: Side): Side => (s === "A" ? "B" : "A");

const state = {
  lang: { A: "en", B: "es" } as Record<Side, string>,
  active: null as Side | null, // whose clock is running
  busy: false, // a turn is being translated
  clock: { A: 0, B: 0 } as Record<Side, number>,
  startedAt: 0,
  memory: emptyMemory() as Memory,
  cloudConsent: false,
  device: "unsupported" as DeviceStatus,
  uid: null as string | null,
  save: false, // opt-in: store this conversation in Firestore
  convId: newConversationId(),
  turns: [] as SavedTurn[],
};

const listener = new Listener();
let ticker = 0;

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

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

// ---------- Setup ----------
for (const s of ["A", "B"] as Side[]) {
  const select = q<HTMLSelectElement>(s, ".lang");
  select.addEventListener("change", () => (state.lang[s] = select.value));

  q<HTMLButtonElement>(s, ".talk").addEventListener("click", () => onTalk(s));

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

if (!canListen) {
  for (const s of ["A", "B"] as Side[]) {
    q<HTMLButtonElement>(s, ".talk").disabled = true;
    q<HTMLElement>(s, ".live").textContent =
      "Speech input isn't available in this browser. Type instead.";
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

byId<HTMLButtonElement>("reset").addEventListener("click", reset);
byId<HTMLButtonElement>("init-device").addEventListener("click", enableDevice);

// ---------- Account, saving, history ----------
watchUser((user) => {
  state.uid = user?.uid ?? null;
  byId<HTMLElement>("user-label").textContent = !user
    ? "offline guest"
    : user.isAnonymous
      ? "guest"
      : (user.displayName ?? user.email ?? "signed in");
  byId<HTMLButtonElement>("signin").hidden = !user?.isAnonymous;
  byId<HTMLInputElement>("save-toggle").disabled = !user;
  byId<HTMLButtonElement>("history").disabled = !user;
});

byId<HTMLButtonElement>("signin").addEventListener("click", () =>
  signInWithGoogle().catch((err) => {
    console.error(err);
    alertInline(`Google sign-in failed: ${(err as Error).message}`);
  }),
);

byId<HTMLInputElement>("save-toggle").addEventListener("change", (e) => {
  state.save = (e.target as HTMLInputElement).checked;
  persist();
});

byId<HTMLButtonElement>("history").addEventListener("click", openHistory);

function persist() {
  if (!state.save || !state.uid || state.turns.length === 0) return;
  void saveConversation(state.uid, {
    id: state.convId,
    langA: state.lang.A,
    langB: state.lang.B,
    summary: state.memory.summary,
    entities: state.memory.entities,
    turns: state.turns,
  });
}

async function openHistory() {
  const dialog = byId<HTMLDialogElement>("history-dialog");
  const list = byId<HTMLElement>("history-list");
  list.replaceChildren(el("p", "muted", "Loading…"));
  dialog.showModal();
  if (!state.uid) return;
  try {
    const convs = await listConversations(state.uid);
    if (convs.length === 0) {
      list.replaceChildren(el("p", "muted", "Nothing saved yet. Turn on 💾 Save during a conversation."));
      return;
    }
    list.replaceChildren(
      ...convs.map((c) => {
        const d = el("details", "conv");
        const sum = el("summary");
        sum.append(
          el("b", "", `${langByCode(c.langA).name} ↔ ${langByCode(c.langB).name}`),
          ` · ${c.turns.length} turns `,
          el("span", "when", c.updatedAt ? c.updatedAt.toDate().toLocaleString() : "saving…"),
        );
        const ol = el("ol");
        for (const t of c.turns) {
          const li = el("li");
          li.append(el("div", "", t.text), el("div", "muted", `→ ${t.translation} ${t.via === "on_device" ? "⚡" : t.via === "in_cloud" ? "☁️" : ""}`));
          ol.append(li);
        }
        d.append(sum, el("p", "muted", c.summary || ""), ol);
        return d;
      }),
    );
  } catch (err) {
    console.error(err);
    list.replaceChildren(el("p", "muted", `Couldn't load history: ${(err as Error).message}`));
  }
}

function alertInline(msg: string) {
  byId<HTMLElement>("user-label").textContent = msg;
}

// ---------- Chess-clock push-to-talk ----------
async function onTalk(s: Side) {
  if (state.busy) return;
  if (state.active === null) return startTalking(s);
  if (state.active === s) return finishTalking(s);
  // The other side is talking: ignore, like a chess clock.
}

async function startTalking(s: Side) {
  stopSpeaking();
  state.active = s;
  state.startedAt = performance.now();
  q<HTMLElement>(s, ".live").textContent = "Listening…";
  render();
  ticker = window.setInterval(renderClocks, 250);
  try {
    await listener.start(langByCode(state.lang[s]).speech, (text) => {
      q<HTMLElement>(s, ".live").textContent = text || "Listening…";
    });
  } catch (err) {
    console.error(err);
    stopClock(s);
    q<HTMLElement>(s, ".live").textContent = "Couldn't start the microphone.";
  }
}

async function finishTalking(s: Side) {
  stopClock(s);
  const text = await listener.stop();
  q<HTMLElement>(s, ".live").textContent = listener.error
    ? `Speech error: ${listener.error}`
    : "";
  if (text) await handleTurn(s, text);
}

function stopClock(s: Side) {
  window.clearInterval(ticker);
  state.clock[s] += performance.now() - state.startedAt;
  state.active = null;
  render();
}

// ---------- One conversation turn ----------
async function handleTurn(s: Side, text: string) {
  const from = state.lang[s];
  const to = state.lang[other(s)];
  state.busy = true;
  render();

  addBubble(s, "mine", text);
  const pending = addBubble(other(s), "theirs pending", "Translating…");

  try {
    if (from === to) {
      fillBubble(pending, text, text, null);
      return;
    }
    const mode = await chooseMode(from, to);
    if (!mode) {
      fillBubble(pending, "Not translated (cloud not allowed).", text, null);
      recordTurn(s, from, to, text, "", "none", 0);
      return;
    }

    let result = await translateTurn(text, from, to, state.memory, mode);
    let escalated = false;
    if (result.via === "on_device" && result.confidence < confidenceThreshold()) {
      const pct = Math.round(result.confidence * 100);
      if (await askConsent(`The on-device model is only ${pct}% sure of this translation. Re-check it with the cloud model?`)) {
        result = await translateTurn(text, from, to, state.memory, InferenceMode.ONLY_IN_CLOUD);
        escalated = true;
      }
    }

    state.memory = remember(state.memory, from, text, result);
    fillBubble(pending, result.translation, text, result, escalated);
    renderMemory(result);
    recordTurn(s, from, to, text, result.translation, result.via, result.ms);
    speak(result.translation, langByCode(to).speech);
  } catch (err) {
    console.error(err);
    fillBubble(pending, `Error: ${(err as Error).message}`, text, null);
  } finally {
    state.busy = false;
    render();
  }
}

function recordTurn(
  side: Side,
  from: string,
  to: string,
  text: string,
  translation: string,
  via: SavedTurn["via"],
  ms: number,
) {
  state.turns.push({ side, from, to, text, translation, via, ms });
  persist();
}

/** Hybrid routing: on-device when possible, cloud only with consent. */
async function chooseMode(from: string, to: string): Promise<Mode | null> {
  const onDevice = deviceLanguages();
  const pairOnDevice = onDevice.has(from) && onDevice.has(to);
  state.device = await deviceStatus();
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

function fillBubble(
  b: HTMLElement,
  translation: string,
  original: string,
  r: Translation | null,
  escalated = false,
) {
  b.classList.remove("pending");
  b.replaceChildren(el("div", "text", translation));
  if (r) b.append(el("div", "original", original));
  const meta = el("div", "meta");
  if (r) {
    const label =
      r.via === "on_device"
        ? `⚡ on-device · ${r.ms} ms`
        : `☁️ cloud${escalated ? " (re-checked)" : ""} · ${r.ms} ms`;
    meta.append(el("span", `badge ${r.via}`, label));
    for (const ref of r.resolvedReferences) {
      meta.append(el("span", "chip", `${ref.phrase} → ${ref.refersTo}`));
    }
  }
  b.append(meta);
  const feed = b.parentElement!;
  feed.scrollTop = feed.scrollHeight;
}

function renderMemory(last: Translation) {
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

function renderClocks() {
  for (const s of ["A", "B"] as Side[]) {
    const running = state.active === s ? performance.now() - state.startedAt : 0;
    q<HTMLElement>(s, ".clock").textContent = fmt(state.clock[s] + running);
  }
}

function render() {
  for (const s of ["A", "B"] as Side[]) {
    const talking = state.active === s;
    const blocked = state.busy || (state.active !== null && !talking);
    sideEl(s).classList.toggle("talking", talking);
    sideEl(s).classList.toggle("waiting", blocked);
    const btn = q<HTMLButtonElement>(s, ".talk");
    btn.textContent = talking ? "⏹ Tap when done" : state.busy ? "Translating…" : "🎙️ Tap to talk";
    btn.disabled = !canListen || blocked;
    q<HTMLSelectElement>(s, ".lang").disabled = state.active !== null || state.busy;
  }
  byId<HTMLElement>("consent-state").hidden = !state.cloudConsent;
  renderClocks();
}

function reset() {
  if (state.active || state.busy) return;
  stopSpeaking();
  state.memory = emptyMemory();
  state.clock = { A: 0, B: 0 };
  state.cloudConsent = false;
  state.convId = newConversationId();
  state.turns = [];
  for (const s of ["A", "B"] as Side[]) {
    q<HTMLElement>(s, ".feed").replaceChildren();
    q<HTMLElement>(s, ".live").textContent = "";
  }
  byId<HTMLElement>("mem-summary").textContent = "Start talking…";
  byId<HTMLElement>("mem-entities").replaceChildren();
  byId<HTMLElement>("mem-refs").replaceChildren();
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

async function refreshDevice() {
  state.device = await deviceStatus();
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

fillLanguageMenus();
render();
void refreshDevice();
// Activates values fetched last launch, then fetches for next launch.
void initRemoteConfig().then(fillLanguageMenus);
