# Devpost submission draft

## Project name
Hybridge: a context-aware hybrid live translator

## Tagline
Two people, one laptop, two languages. Translated on-device by Gemini Nano, with the cloud only when you say so.

## Inspiration
At clinic and community-center front desks, staff talk every day with people who don't
share their language. The conversations are sensitive (symptoms, documents, family
members), the Wi-Fi is often unreliable, and sentence-by-sentence translators get the
small words wrong: "Has **she** taken anything for **it**?" means nothing without
knowing who "she" is and what "it" was.

## What it does
- **Split screen, one half each.** Each person has their own half, their own
  language and a **Talk / Text** switch. In Talk mode the whole half is the button:
  tap it, speak, tap again. In Text mode, tap it and type.
- **The translation appears on the other half** in large text and is read aloud.
- **Context-aware.** The app keeps a rolling memory of the conversation (summary,
  people and things mentioned, recent turns) and sends it with every turn. Resolved
  references appear as chips (`she → daughter`, `it → fever`) on the message.
- **On-device first, cloud when needed, no interruptions.** Every message shows an On-device or Cloud badge.
- **Natural voice:** Gemini TTS reads every translation aloud in a natural, human-sounding voice, in every language (including Ukrainian and Arabic).
- **Plug and play, nothing stored.** No accounts, no history. Memory lives on screen and clears with ↺ or after 5 minutes of silence.

## How we built it with Firebase AI Logic
- **Hybrid inference** with `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })`.
  One model per language pair declares exactly the languages in play to Chrome.
- **Routing:**
  - Both languages supported on-device (en, es, fr, de, ja) and Nano ready → `PREFER_ON_DEVICE`.
  - Otherwise → `ONLY_IN_CLOUD`, with no prompt, so the conversation keeps flowing.
  - Low on-device confidence → a "re-check in cloud" button on that message.
- **Structured output on both backends:** translation, resolved references, new
  entities, updated summary and a confidence score. Chrome's `responseConstraint`
  on-device, `responseSchema` in the cloud.
- **Designed around hybrid limits.** On-device is single-turn, so memory lives in the
  prompt instead of `startChat`.
- **`response.inferenceSource`** drives the on-device/cloud badge and timing.
- **App Check** (required), with cached standard tokens: limited-use tokens added ~0.6 s to every cloud call, too slow for live conversation.
- **Remote Config with real-time updates** holds the cloud model, the AI Logic provider
  (Agent Platform Gemini API or Gemini Developer API), the on-device language list, the
  confidence threshold and the voices. Publishing a change in the console updates the
  running app within seconds, no reload or redeploy.
- **Gemini TTS** through AI Logic (`gemini-3.1-flash-tts-preview`), streamed PCM audio, for a natural voice online; offline it falls back to the browser's on-device voice, so speech is hybrid too. Only the translated text goes to the cloud for speech.
- **Speed:** each turn is a short, streamed translation-only call; the memory notes run in the background so the next speaker never waits.
- **Hosting** serves the live demo.

## Challenges
- Chrome aborts on-device requests that declare unsupported languages. So routing is
  decided before the call, from a Remote Config list, rather than relying on fallback.
- Getting reliable JSON from a small on-device model, with a safe fallback when it
  doesn't comply.
- Keeping context useful while staying inside the on-device token budget.

## What we learned
TODO (Ryan): personal notes.

## What's next
- An organization glossary (clinic terms, local place names) loaded through Remote Config.
- An Android version with Gemini Nano through the same SDK.

## Built with
firebase-ai-logic, gemini-nano, gemini, chrome-prompt-api, app-check, remote-config,
gemini-tts, firebase-hosting, typescript, vite, web-speech-api
