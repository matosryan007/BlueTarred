import {
  activate,
  fetchConfig,
  getRemoteConfig,
  getValue,
  onConfigUpdate,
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
  // Per-language voice overrides (JSON: language code -> Gemini TTS voice).
  // These win over the side's voice; e.g. a deep male voice for Hungarian.
  tts_voice_by_language: '{"hu":"Charon"}',
  // Firebase AI Logic provider for cloud calls: "agent_platform" (Vertex AI
  // Gemini API, billed through the Blaze plan) or "gemini_developer"
  // (Gemini Developer API, free tier or AI Studio prepaid credits).
  ai_provider: "agent_platform",
};

const rc = getRemoteConfig(app);
rc.defaultConfig = RC_DEFAULTS;
rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV
  ? 60_000
  : 60 * 60_000;

/**
 * Start-up: activate what was fetched last time right away, fetch fresh values
 * in the background, then listen for real-time updates. When someone publishes
 * a change in the Firebase console, the running app picks it up within
 * seconds, with no reload. onChange gets the names of the keys that changed.
 */
export async function initRemoteConfig(onChange: (keys: string[]) => void) {
  try {
    await activate(rc);
  } catch (err) {
    console.warn("Remote Config activate failed; using defaults", err);
  }
  fetchConfig(rc)
    .then(() => activate(rc))
    .then((changed) => {
      if (changed) onChange(Object.keys(RC_DEFAULTS));
    })
    .catch((err) =>
      console.warn("Remote Config fetch failed; using cached/defaults", err),
    );

  onConfigUpdate(rc, {
    next: async (update) => {
      await activate(rc);
      onChange([...update.getUpdatedKeys()]);
    },
    error: (err) => console.warn("Remote Config real-time listener error", err),
    complete: () => {},
  });
}

export type AiProvider = "agent_platform" | "gemini_developer";
export const aiProvider = (): AiProvider =>
  getValue(rc, "ai_provider").asString() === "gemini_developer"
    ? "gemini_developer"
    : "agent_platform";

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

function voiceOverrides(): Record<string, string> {
  try {
    const v = JSON.parse(getValue(rc, "tts_voice_by_language").asString());
    return v && typeof v === "object" ? v : {};
  } catch {
    return {}; // bad JSON in the console: ignore the overrides
  }
}

/**
 * Gemini TTS prebuilt voice for reading a translation to one side. A
 * per-language override (tts_voice_by_language) wins over the side's voice.
 */
export const ttsVoice = (side: "A" | "B", lang: string) =>
  voiceOverrides()[lang] ||
  getValue(rc, side === "A" ? "tts_voice_a" : "tts_voice_b").asString();
