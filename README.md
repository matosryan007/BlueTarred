# BlueTarred: context-aware hybrid live translator

Built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference**.

Two people who don't share a language sit across one laptop. Each has their own
half of the screen and a big talk button, like a chess clock: tap, speak, tap again.
The translation appears on the other half and is read aloud.

- **On-device first.** Turns are translated by **Gemini Nano in Chrome** when both
  languages are supported on-device: private, instant, free, and it works offline.
- **Cloud only with consent.** If a language isn't available on-device, Nano isn't
  ready, or Nano isn't confident, the app asks before sending anything to **cloud
  Gemini**. Every message shows a **⚡ on-device** or **☁️ cloud** badge.
- **Translates the conversation, not single sentences.** A rolling memory (summary,
  people and things mentioned, last 3 turns) goes into each prompt, so "Has *she*
  taken anything for *it*?" comes out right. Resolved references show as chips
  (`she → daughter`) and in the memory panel.

**Audience:** clinic and community-center front desks serving immigrants and refugees,
where conversations are sensitive, Wi-Fi is unreliable, and a wrong "it" matters.

## How Firebase is used

| Product | Where | What it does |
|---|---|---|
| **AI Logic (hybrid)** | [src/ai/translate.ts](src/ai/translate.ts) | `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })` per language pair. `PREFER_ON_DEVICE` when the pair is supported on-device, `ONLY_IN_CLOUD` after consent. Structured JSON output on both backends (Chrome `responseConstraint` / Gemini `responseSchema`). `response.inferenceSource` drives the badge |
| | [src/ai/device.ts](src/ai/device.ts) | `initializeDeviceModel()` downloads Gemini Nano after a click |
| **App Check** | [src/firebase.ts](src/firebase.ts) | reCAPTCHA in production, debug token on localhost; limited-use tokens for AI Logic |
| **Remote Config** | [src/remoteConfig.ts](src/remoteConfig.ts), [remoteconfig.template.json](remoteconfig.template.json) | Cloud model name, on-device language list, confidence threshold. Values fetched now are used on the next launch |
| **Authentication** | [src/auth.ts](src/auth.ts) | Anonymous account for everyone; "Sign in with Google" upgrades it and keeps saved data |
| **Firestore** | [src/history.ts](src/history.ts), [firestore.rules](firestore.rules) | Opt-in "💾 Save" stores turns under `users/{uid}/conversations`, with an offline cache that syncs later. Rules: owner-only, schema and size checks |
| **Hosting** | [firebase.json](firebase.json) | Live demo |

### Hybrid routing
| Situation | Mode | Badge |
|---|---|---|
| Both languages on-device (en, es, fr, de, ja) and Nano ready | `PREFER_ON_DEVICE` | ⚡ |
| A language not available on-device (e.g. Ukrainian, Arabic) | consent → `ONLY_IN_CLOUD` | ☁️ |
| Nano not downloaded / browser unsupported | consent → `ONLY_IN_CLOUD` | ☁️ |
| On-device confidence below threshold | consent → cloud re-check | ☁️ re-checked |
| Consent declined | nothing sent | — |

On-device inference is single-turn, so conversation memory is built by the app and
included in each prompt instead of using `startChat`.

Speech uses browser APIs: Web Speech API for speech-to-text (on-device when Chrome
has the language pack) and `speechSynthesis` for text-to-speech.

## Run locally

Requirements: Node 20+, desktop Chrome 139+.

1. Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart
   Chrome. Optional: without it, everything goes to the cloud (with consent).
2. Install and start:
   ```bash
   npm install
   cp .env.example .env.local   # optional: add a registered App Check debug token
   npm run dev
   ```
3. Open http://localhost:5173. On first run with no token set, copy the App Check
   debug token from the browser console and register it in Firebase console → App
   Check → Manage debug tokens.
4. Click **Enable on-device model**, pick a language on each side, and tap to talk
   (or type).

Firebase console setup: enable **Anonymous** and **Google** sign-in under
Authentication → Sign-in method.

## Deploy

```bash
npx firebase-tools deploy --only firestore:rules,remoteconfig
npm run deploy   # builds and deploys to Firebase Hosting
```

## License

[Apache 2.0](LICENSE)
