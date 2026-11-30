# Devpost submission draft

## Project name
Hybridge: a context-aware hybrid live translator

## Tagline
Two people, one laptop, two languages. Translated on-device by Gemini Nano, with the cloud stepping in when it's needed.

## Inspiration
At clinic and community-center front desks, staff talk every day with people who don't
share their language. The conversations are sensitive (symptoms, documents, family
members), the Wi-Fi is often unreliable, and sentence-by-sentence translators get the
small words wrong: "Has **she** taken anything for **it**?" means nothing without
knowing who "she" is and what "it" was.

## What it does
- **Split screen, one half each.** Each person has their own half, their own
  language. The whole half is the talk button: tap it, speak, tap again. Or type
  in the box at the bottom instead.
- **The translation appears on the other half** in large text and is read aloud.
- **Context-aware.** The app keeps a rolling memory of the conversation (summary,
  people and things mentioned, recent turns) and sends it with every turn, so "she" and "it" come out right.
- **On-device first, cloud when needed, no interruptions.** The screen shows a clean conversation; each translation has a small, faded On-device or Cloud marker, with no timers or prompts.
- **Natural voice:** Gemini TTS reads every translation aloud in a natural, human-sounding voice, in every language (including Ukrainian and Arabic).
- **Plug and play, nothing stored.** No accounts, no history. Memory lives on screen and clears with ↺ or after 5 minutes of silence.

## How we built it with Firebase AI Logic
- **Hybrid inference** with `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })`.
  One model per language pair declares exactly the languages in play to Chrome.
- **Routing:**
  - Both languages supported on-device (en, es, fr, de, ja) and Nano ready → `PREFER_ON_DEVICE`.
  - Otherwise → `ONLY_IN_CLOUD`, with no prompt, so the conversation keeps flowing.
- **Structured output on both backends:** translation, resolved references, new
  entities, updated summary and a confidence score. Chrome's `responseConstraint`
  on-device, `responseSchema` in the cloud.
- **Designed around hybrid limits.** On-device is single-turn, so memory lives in the
  prompt instead of `startChat`.
- **`response.inferenceSource`** drives the small On-device / Cloud marker on each translation.
- **App Check** (required), with cached standard tokens: limited-use tokens added ~0.6 s to every cloud call, too slow for live conversation.
- **Remote Config with real-time updates** holds the cloud model, the AI Logic provider
  (Agent Platform Gemini API or Gemini Developer API), the on-device language list, the
  confidence threshold and the voices. Publishing a change in the console updates the
  running app within seconds, no reload or redeploy.
- **Gemini TTS** through AI Logic (`gemini-3.1-flash-tts-preview`), streamed PCM audio, for a natural voice online. It speaks sentence by sentence while the translation is still streaming, so the voice starts after the first sentence instead of the last; offline it falls back to the browser's on-device voice, so speech is hybrid too. Only the translated text goes to the cloud for speech.
- **Speed:** each turn is a short, streamed translation-only call; the memory notes run in the background so the next speaker never waits.
- **Hosting** serves the live demo.

## Challenges
- Chrome aborts on-device requests that declare unsupported languages. So routing is
  decided before the call, from a Remote Config list, rather than relying on fallback.
- Getting reliable JSON from a small on-device model, with a safe fallback when it
  doesn't comply.
- Keeping context useful while staying inside the on-device token budget.

## What we learned
- **Hybrid isn't one switch, it's a decision per task.** Translation runs on-device
  when it can; the natural voice needs the cloud; offline, the voice falls back to the
  browser's on-device one. Deciding where each piece runs, and why, shaped the whole
  app.
- **Know the on-device limits before designing around them.** Gemini Nano in Chrome
  supports five languages, and Chrome aborts a request that declares any other
  language. So instead of relying on fallback, we route each turn before calling the
  model, from a language list we can change live in Remote Config.
- **On-device is single-turn, so we built the memory ourselves.** There's no chat
  history on-device, so a short summary, the people and things mentioned, and the last
  few turns go into every prompt. That is what makes "she" and "it" translate
  correctly.
- **Speed came from many small fixes, not one big one.** Our first version took about
  20 seconds per turn. We got it down by:
  - streaming the translation and splitting off the memory work into a background
    call;
  - giving translations priority over that background call, since Gemini Nano
    handles one request at a time;
  - caching App Check tokens, because limited-use tokens added about 0.6 s to every
    cloud call;
  - speaking each sentence as soon as it's translated.
- **Fluency beats showing off the tech.** We removed the cloud consent prompt, the
  timers, the context chips and the Talk/Text switch. Each one was interesting to
  build but slowed the conversation down. What's left is a clean back-and-forth, with
  only a small On-device / Cloud marker.
- **Remote Config is more than feature flags.** Real-time updates let us change the
  cloud model, the AI provider and the voices while the app was running, with no
  redeploy. That included switching from the Gemini Developer API to the Agent
  Platform provider when we hit billing limits.
- **Small prompt details matter for voice.** Naming the language in the TTS prompt
  and asking for native pronunciation fixed accents that sounded wrong, for example in
  Hungarian.

## What's next
- An organization glossary (clinic terms, local place names) loaded through Remote Config.
- A native Android version, using Gemini Nano on-device through Firebase AI Logic's
  hybrid inference, so front-desk staff and field volunteers get private, offline
  translation on the phone they already carry. Today the web app already runs in
  Chrome on Android, using the cloud for every turn.

## Built with
firebase-ai-logic, gemini-nano, gemini, chrome-prompt-api, app-check, remote-config,
gemini-tts, firebase-hosting, typescript, vite, web-speech-api
