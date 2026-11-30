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
  { code: "it", name: "Italian", speech: "it-IT" },
  { code: "hu", name: "Hungarian", speech: "hu-HU" },
];

export const langByCode = (code: string): Lang =>
  LANGS.find((l) => l.code === code) ?? LANGS[0];

// The on-device language list, cloud model and confidence threshold come
// from Remote Config (see src/remoteConfig.ts). Chrome aborts on-device
// requests that declare a language outside that list.
