export interface Lang {
  code: string; // ISO code used by the on-device model
  name: string; // English name, used in prompts and UI
  speech: string; // BCP-47 tag for speech recognition / synthesis
}

export const LANGS: Lang[] = [
  { code: "en", name: "English", speech: "en-US" },
  { code: "es", name: "Spanish", speech: "es-ES" },
  { code: "fr", name: "French", speech: "fr-FR" },
  { code: "de", name: "German", speech: "de-DE" },
  { code: "ja", name: "Japanese", speech: "ja-JP" },
  { code: "uk", name: "Ukrainian", speech: "uk-UA" },
  { code: "ar", name: "Arabic", speech: "ar-SA" },
  { code: "ru", name: "Russian", speech: "ru-RU" },
  { code: "zh", name: "Chinese", speech: "zh-CN" },
];

export const langByCode = (code: string): Lang =>
  LANGS.find((l) => l.code === code) ?? LANGS[0];

// Languages Gemini Nano in Chrome accepts on-device (checked 2026-11-27).
// Chrome aborts on-device requests that declare any other language.
// TODO: load from Remote Config so new languages don't need a redeploy.
export const DEVICE_LANGS = new Set(["en", "es", "fr", "de", "ja"]);

// On-device answers below this self-reported confidence get a cloud re-check.
// TODO: load from Remote Config.
export const CONFIDENCE_THRESHOLD = 0.6;
