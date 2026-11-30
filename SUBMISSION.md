# Devpost submission (paste-ready)

Each heading below is a Devpost form field. Copy the text under it.

## Project name
Hybridge

## Elevator pitch / tagline
Two people, one laptop, two languages. A context-aware live translator that runs on-device with Gemini Nano, with the cloud stepping in when it's needed.

## Links ("Try it out")
- Live app: https://buildhybridai-mr007.web.app
- Code: https://github.com/matosryan007/Hybridge

## Video
TODO: YouTube link

## Built with
firebase-ai-logic, gemini-nano, gemini, gemini-tts, chrome-prompt-api, firebase-app-check, firebase-remote-config, firebase-hosting, typescript, vite, web-speech-api

---

## About the project (paste everything below into the story field)

## Inspiration
At clinic and community-center front desks, staff talk every day with people who don't
share their language. These conversations are sensitive (symptoms, documents, family
members), the Wi-Fi is often unreliable, and sentence-by-sentence translators get the
small words wrong. "Has **she** taken anything for **it**?" means nothing without
knowing who "she" is and what "it" was. We wanted a translator that is private by
default, keeps working offline, and understands the conversation, not just the
sentence.

## What it does
Hybridge turns one laptop into a two-way interpreter for a face-to-face conversation.

- **Split screen, one half each.** Each person picks their language (11 to choose
  from) and gets their own half of the screen, tinted with their flag's colours.
- **Tap to talk, or type.** The whole half is the talk button: tap, speak, tap again.
  A text box at the bottom works too.
- **The translation appears on the other half** in large text and is read aloud in a
  natural voice, starting with the first sentence while the rest is still being
  translated.
- **Context-aware.** A rolling memory of the conversation (a short summary, the people
  and things mentioned, and the last few turns) goes into every translation, so "she"
  and "it" come out right.
- **On-device first, cloud when needed, no interruptions.** English, Spanish, French,
  German and Japanese are translated by Gemini Nano on the laptop: private, fast, free
  and offline. Ukrainian, Arabic, Russian, Chinese, Italian and Hungarian go to cloud
  Gemini automatically. A small On-device or Cloud marker under each translation shows
  where it ran.
- **Works offline.** With no connection, on-device translation keeps going and the
  voice switches to the computer's built-in voice.
- **Nothing stored.** No accounts and no history. The conversation lives on screen
  only and clears with the reset button or after 5 minutes of silence.

## How we built it
Hybridge is a TypeScript web app (Vite) built on **Firebase AI Logic**.

- **Hybrid inference:** `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })`,
  one model per language pair, declaring exactly the languages in play to Chrome.
  - Both languages supported on-device and Gemini Nano ready → `PREFER_ON_DEVICE`.
  - Otherwise → `ONLY_IN_CLOUD`, with no prompt, so the conversation keeps flowing.
  - `response.inferenceSource` drives the On-device / Cloud marker.
- **Two calls per turn:**
  - A fast, streamed, translation-only call that the next speaker never has to wait
    behind.
  - A background call returning structured JSON (resolved references, new people and
    things, an updated summary) that feeds the memory for later turns. It uses
    Chrome's `responseConstraint` on-device and `responseSchema` in the cloud.
- **Designed around hybrid limits.** On-device inference is single-turn, so the memory
  is built by the app and placed in every prompt instead of using `startChat`.
- **Gemini TTS through AI Logic** (`gemini-3.1-flash-tts-preview`) streams PCM audio
  for a natural voice. Each sentence is sent as soon as it's translated, and playback
  stays in order. Offline, speech falls back to the browser's on-device voice, so the
  voice is hybrid too.
- **Firebase App Check** protects every AI call: reCAPTCHA in production, a debug
  token locally.
- **Firebase Remote Config with real-time updates** holds:
  - the cloud model;
  - the AI Logic provider (Agent Platform Gemini API or Gemini Developer API);
  - the on-device language list;
  - the TTS model and voices, including per-language voices.

  A change published in the console reaches the running app within seconds, with no
  reload or redeploy.
- **Firebase Hosting** serves the live app.

## Challenges we ran into
- **Chrome aborts on-device requests that declare unsupported languages.** So routing
  is decided before each call, from a language list in Remote Config, rather than
  relying on fallback.
- **Speed.** The first version took about 20 seconds per turn. Gemini Nano handles one
  request at a time, so the background memory call was blocking the next translation.
  We made translations always go first:
  - memory work waits until the screen is idle, is batched, and is cancelled when
    someone starts talking;
  - translations are streamed;
  - App Check tokens are cached (limited-use tokens added about 0.6 s to every cloud
    call).
- **Getting reliable JSON from a small on-device model,** with a safe fallback when it
  doesn't comply.
- **Billing and quotas for the voice.** The free tier allows only a few TTS requests a
  day. We moved to the Agent Platform provider on the Blaze plan and made the provider
  switchable live through Remote Config.

## Accomplishments that we're proud of
- **A real conversation flow:** tap, talk, and hear the translation, with no menus,
  prompts or mode switches in the way.
- **Context that actually works on-device:** pronouns and references resolve correctly
  even though Gemini Nano is single-turn.
- **Hybrid on every layer:** translation, voice and routing each run on-device when
  they can and in the cloud when they must, and the conversation never stops to ask.
- **It keeps working when the Wi-Fi drops.**

## What we learned
- **Hybrid isn't one switch, it's a decision per task.** Translation runs on-device
  when it can; the natural voice needs the cloud; offline, the voice falls back to the
  browser's on-device one. Deciding where each piece runs, and why, shaped the whole
  app.
- **Know the on-device limits before designing around them.** Gemini Nano in Chrome
  supports five languages, and Chrome aborts a request that declares any other
  language. So we route each turn before calling the model.
- **On-device is single-turn, so we built the memory ourselves.** A short summary, the
  people and things mentioned, and the last few turns go into every prompt. That is
  what makes "she" and "it" translate correctly.
- **Speed came from many small fixes, not one big one:** streaming, putting
  translations ahead of background work, cached App Check tokens, and speaking each
  sentence as soon as it's translated.
- **Fluency beats showing off the tech.** We removed a cloud consent prompt, timers,
  context chips and a Talk/Text switch. Each was interesting to build but slowed the
  conversation down.
- **Remote Config is more than feature flags.** Real-time updates let us change the
  model, the AI provider and the voices while the app was running.
- **Small prompt details matter for voice.** Naming the language in the TTS prompt and
  asking for native pronunciation fixed accents that sounded wrong, for example in
  Hungarian.

## What's next for Hybridge
- **A native Android version,** using Gemini Nano on-device through Firebase AI
  Logic's hybrid inference, so front-desk staff and field volunteers get private,
  offline translation on the phone they already carry. Today the web app already runs
  in Chrome on Android, using the cloud for every turn.
- **An organization glossary** (clinic terms, local place names) delivered through
  Remote Config.
- **More on-device languages** as Gemini Nano adds them. Each one is a single change in
  Remote Config.
