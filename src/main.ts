import "./style.css";
import { MODES, runPrompt, type Mode } from "./ai/model";
import { deviceStatus, initDevice, type DeviceStatus } from "./ai/device";

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;

const statusEl = $<HTMLElement>("device-status");
const hintEl = $<HTMLElement>("device-hint");
const progressEl = $<HTMLProgressElement>("download-progress");
const initBtn = $<HTMLButtonElement>("init-device");
const promptEl = $<HTMLTextAreaElement>("prompt");
const modeEl = $<HTMLSelectElement>("mode");
const sendBtn = $<HTMLButtonElement>("send");
const badgeEl = $<HTMLElement>("source-badge");
const outputEl = $<HTMLElement>("output");

const STATUS_TEXT: Record<DeviceStatus, string> = {
  available: "ready ⚡",
  downloadable: "not downloaded yet",
  downloading: "downloading…",
  unavailable: "not available on this device",
  unsupported: "not supported in this browser",
};

for (const mode of MODES) {
  modeEl.add(new Option(mode.replaceAll("_", " "), mode));
}

async function refreshStatus() {
  const status = await deviceStatus();
  statusEl.textContent = STATUS_TEXT[status];
  initBtn.hidden = status === "available";
  initBtn.disabled = status === "unavailable" || status === "unsupported";
  hintEl.hidden = status !== "unsupported";
  hintEl.textContent =
    "Use desktop Chrome 139+ and enable chrome://flags/#prompt-api-for-gemini-nano-multimodal-input, then restart. Cloud mode still works without it.";
}

initBtn.addEventListener("click", async () => {
  initBtn.disabled = true;
  progressEl.hidden = false;
  statusEl.textContent = "downloading…";
  try {
    await initDevice((f) => (progressEl.value = f));
  } catch (err) {
    console.error(err);
    statusEl.textContent = "download failed (see console)";
  } finally {
    progressEl.hidden = true;
    await refreshStatus();
  }
});

sendBtn.addEventListener("click", async () => {
  const prompt = promptEl.value.trim();
  if (!prompt) return;
  sendBtn.disabled = true;
  outputEl.textContent = "";
  badgeEl.hidden = true;
  try {
    const { source, ms } = await runPrompt(
      modeEl.value as Mode,
      prompt,
      (text) => (outputEl.textContent += text),
    );
    badgeEl.className = `badge ${source}`;
    badgeEl.textContent =
      source === "on_device"
        ? `⚡ on-device · ${ms} ms`
        : source === "in_cloud"
          ? `☁️ cloud · ${ms} ms`
          : `? unknown · ${ms} ms`;
    badgeEl.hidden = false;
  } catch (err) {
    console.error(err);
    outputEl.textContent = `Error: ${(err as Error).message}`;
  } finally {
    sendBtn.disabled = false;
  }
});

refreshStatus();
