# Hybridge: context-aware hybrid live translator

Built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference**.

Two people who don't share a language sit across one laptop. Each has their own
half of the screen. The whole half is the talk button: tap it, speak, tap again.
Or type in the box at the bottom instead.
The translation appears on the other half and is read aloud.

- **On-device first.** Turns are translated by **Gemini Nano in Chrome** when both
  languages are supported on-device: private, instant, free, and it works offline.
- **Cloud when needed, no interruptions.** If a language isn't available on-device or
  Nano isn't ready, the turn goes straight to **cloud Gemini**, so the conversation
  never stops for a prompt. Each translation carries a small, faded
  **On-device** or **Cloud** marker; no timers or extra bubbles.
- **Translates the conversation, not single sentences.** A rolling memory (summary,
  people and things mentioned, last 3 turns) goes into each prompt, so "Has *she*
  taken anything for *it*?" comes out right. ↺ next to **Conversation history** in the top bar clears it.

**Audience:** clinic and community-center front desks serving immigrants and refugees,
where conversations are sensitive, Wi-Fi is unreliable, and a wrong "it" matters.

## How Firebase is used

| Product | Where | What it does |
|---|---|---|
| **AI Logic (hybrid)** | [src/ai/translate.ts](src/ai/translate.ts) | `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })` per language pair. `PREFER_ON_DEVICE` when the pair is supported on-device, `ONLY_IN_CLOUD` otherwise. Structured JSON output on both backends (Chrome `responseConstraint` / Gemini `responseSchema`). `response.inferenceSource` drives the small On-device / Cloud marker on each translation |
| | [src/ai/device.ts](src/ai/device.ts) | `initializeDeviceModel()` downloads Gemini Nano after a click |
| **App Check** | [src/firebase.ts](src/firebase.ts) | reCAPTCHA in production, debug token on localhost. Standard (cached) tokens: limited-use tokens added ~0.6 s to every cloud request |
| **Remote Config** | [src/remoteConfig.ts](src/remoteConfig.ts), [remoteconfig.template.json](remoteconfig.template.json) | Cloud model name, AI Logic provider (Agent Platform / Gemini Developer API), on-device language list, TTS model, voices and per-language voice overrides. **Real-time updates:** a change published in the console reaches the running app within seconds, with no reload |
| **Hosting** | [firebase.json](firebase.json) | Live demo |

### Hybrid routing
| Situation | Mode |
|---|---|
| Both languages on-device (en, es, fr, de, ja) and Nano ready | `PREFER_ON_DEVICE` |
| A language not available on-device (e.g. Ukrainian, Arabic) | `ONLY_IN_CLOUD` |
| Nano not downloaded / browser unsupported | `ONLY_IN_CLOUD` |
| Offline, both languages on-device | `ONLY_ON_DEVICE` (never tries the cloud) |
| Offline, a cloud language | No call; a message says which languages work offline |

On-device inference is single-turn, so conversation memory is built by the app and
included in each prompt instead of using `startChat`.

Speech-to-text uses the browser's Web Speech API (on-device when Chrome has the
language pack). Translations are read aloud with a natural voice from
**Gemini TTS through Firebase AI Logic** (streamed audio; sends only the translated
text). Speech starts sentence by sentence: each sentence is spoken as soon as it's
translated, while the rest is still being written. Offline, it falls back to the browser's built-in on-device voice, so the voice is hybrid too.

## Run locally

Requirements: Node 20+, desktop Chrome 139+.

1. Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart
   Chrome. Optional: without it, everything goes to the cloud.
2. Install and start:
   ```bash
   npm install
   cp .env.example .env.local   # optional: add a registered App Check debug token
   npm run dev
   ```
3. Open http://localhost:5173. On first run with no token set, copy the App Check
   debug token from the browser console and register it in Firebase console → App
   Check → Manage debug tokens.
4. Click **Enable on-device model**, pick a language on each side, choose Talk or
   Text, and tap your half of the screen.

**Nothing is stored.** There are no accounts and no history: the conversation and
its memory live only on screen and clear with ↺ or after 5 minutes of silence.
Firestore rules are fully closed ([firestore.rules](firestore.rules)).

## Deploy

```bash
npx firebase-tools deploy --only firestore:rules,remoteconfig
npm run deploy   # builds and deploys to Firebase Hosting
```

## License

[Apache 2.0](LICENSE)
