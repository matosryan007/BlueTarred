# Devpost submission draft

## Project name
BlueTarred: a context-aware hybrid live translator

## Tagline
Two people, one laptop, two languages. Translated on-device by Gemini Nano, with the cloud only when you say so.

## Inspiration
At clinic and community-center front desks, staff talk every day with people who don't
share their language. The conversations are sensitive (symptoms, documents, family
members), the Wi-Fi is often unreliable, and sentence-by-sentence translators get the
small words wrong: "Has **she** taken anything for **it**?" means nothing without
knowing who "she" is and what "it" was.

## What it does
- **Split screen, chess-clock style.** Each person has their own half, their own
  language and a big talk button. Tap, speak, tap again. Each side's clock shows how
  long they've talked.
- **The translation appears on the other half** in large text and is read aloud.
- **Context-aware.** The app keeps a rolling memory of the conversation (summary,
  people and things mentioned, recent turns) and sends it with every turn. Resolved
  references appear as chips (`she → daughter`, `it → fever`) and in a live memory panel.
- **On-device first, cloud with consent.** Every message shows ⚡ on-device or ☁️ cloud.
- **Optional history** saved to the user's account, available offline.

## How we built it with Firebase AI Logic
- **Hybrid inference** with `getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })`.
  One model per language pair declares exactly the languages in play to Chrome.
- **Routing:**
  - Both languages supported on-device (en, es, fr, de, ja) and Nano ready → `PREFER_ON_DEVICE`.
  - Otherwise, or when Nano reports low confidence → a consent dialog → `ONLY_IN_CLOUD`.
  - Declining sends nothing.
- **Structured output on both backends:** translation, resolved references, new
  entities, updated summary and a confidence score. Chrome's `responseConstraint`
  on-device, `responseSchema` in the cloud.
- **Designed around hybrid limits.** On-device is single-turn, so memory lives in the
  prompt instead of `startChat`.
- **`response.inferenceSource`** drives the ⚡/☁️ badge and timing.
- **App Check** (required) with limited-use tokens.
- **Remote Config** holds the cloud model, on-device language list and confidence
  threshold, so routing changes without a redeploy.
- **Authentication:** anonymous by default, with an upgrade to Google that keeps the data.
- **Firestore** stores opt-in saved conversations with an offline cache and owner-only rules.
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
- Gemini TTS voices for natural speech when online.
- An organization glossary (clinic terms, local place names) shared through Firestore.
- An Android version with Gemini Nano through the same SDK.

## Built with
firebase-ai-logic, gemini-nano, gemini, chrome-prompt-api, app-check, remote-config,
firebase-auth, firestore, firebase-hosting, typescript, vite, web-speech-api
