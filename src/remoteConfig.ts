import {
  activate,
  fetchConfig,
  getRemoteConfig,
  getValue,
} from "firebase/remote-config";
import { app } from "./firebase";

// In-app defaults: the app works offline and before the first fetch.
// Keep in sync with remoteconfig.template.json.
export const RC_DEFAULTS = {
  cloud_model: "gemini-3.5-flash-lite",
  device_languages: "en,es,fr,de,ja",
  confidence_threshold: 0.6,
  tts_model: "gemini-3.1-flash-tts-preview",
  tts_voice_a: "Kore",
  tts_voice_b: "Puck",
};

const rc = getRemoteConfig(app);
rc.defaultConfig = RC_DEFAULTS;
rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV
  ? 60_000
  : 60 * 60_000;

/**
 * "Load for next startup": activate what was fetched last time right away,
 * then fetch new values in the background for the next launch.
 */
export async function initRemoteConfig() {
  try {
    await activate(rc);
  } catch (err) {
    console.warn("Remote Config activate failed; using defaults", err);
  }
  fetchConfig(rc).catch((err) =>
    console.warn("Remote Config fetch failed; using cached/defaults", err),
  );
}

export const cloudModel = () => getValue(rc, "cloud_model").asString();

export const deviceLanguages = () =>
  new Set(
    getValue(rc, "device_languages")
      .asString()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

export const confidenceThreshold = () => {
  const n = getValue(rc, "confidence_threshold").asNumber();
  return n > 0 && n <= 1 ? n : RC_DEFAULTS.confidence_threshold;
};

export const ttsModel = () => getValue(rc, "tts_model").asString();

/** Gemini TTS prebuilt voice for each side of the screen. */
export const ttsVoice = (side: "A" | "B") =>
  getValue(rc, side === "A" ? "tts_voice_a" : "tts_voice_b").asString();
