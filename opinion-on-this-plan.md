# Hybridge: Context-Aware Hybrid Live Translator

**#BuildHybridAI 2026 · Platform: Web (desktop Chrome) · Built on Firebase AI Logic hybrid inference**

## Overview
A face-to-face conversation translator for two people who don't share a language,
running on one laptop placed between them. Each turn is translated with **Gemini Nano
on-device** through the **Firebase AI Logic hybrid SDK**, so conversations stay private,
fast, free and work offline. When the on-device model can't handle a turn (language
not supported, low confidence, model not downloaded), the same SDK **escalates to cloud
Gemini**, but only with the users' consent.

What sets it apart: it translates the **conversation, not single sentences**. It keeps a
rolling memory of who and what has been mentioned, so pronouns, names and follow-up
questions come out right.

## Target audience
**Clinic and community-center front desks serving immigrants and refugees.** They hold
short, sensitive conversations (symptoms, documents, appointments) where:
- the private details shouldn't leave the device (on-device by default),
- Wi-Fi is unreliable or locked down (offline works),
- mistranslating "it", "she" or "that one" causes real errors (context-aware).

Secondary: travelers and volunteers in the field.

## Problem
- Sentence-by-sentence translators lose context: "What colour is **it**?" or "Give **her**
  the form" are translated without knowing what "it" or "her" refers to.
- Cloud translators send sensitive conversations to a server and stop working offline.
- Fully offline translators fall back to lower quality, with no way to get help on a hard
  sentence.

## How it works (one turn)
1. **Speak.** The person taps their side and talks. The Web Speech API turns speech into
   text (platform feature, not AI Logic).
2. **Build the context prompt.** The prompt combines the **rolling conversation summary**,
   the **entity list** (people, objects, places and what they refer to), the last 2–3
   turns and the new utterance. It stays within the on-device token budget.
3. **Translate with hybrid inference.**
   `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, ... })` returns
   **structured JSON**:
   ```json
   {
     "translation": "...",
     "resolvedReferences": [{ "phrase": "it", "refersTo": "the new car" }],
     "newEntities": [{ "name": "Ana", "type": "person", "note": "speaker A's sister" }],
     "confidence": 0.0
   }
   ```
4. **Route.** `response.inferenceSource` shows **on-device** or **cloud** on every
   message. If confidence is low or the language pair isn't supported on-device, a
   prompt asks *"Use cloud for a better translation?"*. If the users agree, the turn
   re-runs with `InferenceMode.ONLY_IN_CLOUD`.
5. **Speak the translation.** On-device `speechSynthesis` by default. Optionally, cloud
   **Gemini TTS** (`gemini-3.1-flash-tts-preview`) for natural voices, when online and
   opted in.
6. **Update memory.** The new entities and a refreshed short summary are kept locally.
   The summary refresh is another on-device call.
7. **After the conversation (optional, cloud).** A bilingual summary and a list of
   follow-ups (e.g. "bring passport Tuesday"), saved to the user's history.

## Hybrid routing: on-device vs cloud
| Task | Where it runs | Why |
|---|---|---|
| Translate a turn (both languages in de/en/es/fr/ja) | On-device (`PREFER_ON_DEVICE`) | Private, instant, free, offline |
| Resolve references + extract entities | On-device (same structured call) | Fits single-turn JSON output |
| Refresh the conversation summary | On-device | Short text task |
| Low-confidence turn | Cloud, after user consent | Higher quality reasoning |
| Language not supported on-device | Cloud, after user consent | Coverage |
| Nano not downloaded / unsupported browser | Cloud fallback (automatic, shown with a badge) | Availability |
| Natural-voice TTS | Cloud Gemini TTS (optional) | Audio output isn't available on-device |
| End-of-conversation summary | Cloud (optional) | Long, multi-part output |

**Designed around hybrid limits:** on-device is single-turn text only (no chat, no
audio, no tools). Conversation memory is therefore built by **our own rolling summary +
entity list inside each prompt**, not with `startChat`.

## Firebase products
| Product | Use |
|---|---|
| **Firebase AI Logic** (required) | Hybrid translation, reference resolution, summaries, optional TTS |
| **App Check** (required) | reCAPTCHA in production, debug token on localhost; limited-use tokens |
| **Remote Config** | Cloud model name, prompt templates, confidence threshold, supported-language list |
| **Authentication** | Anonymous sign-in by default; Google sign-in to keep history |
| **Firestore** (offline persistence) | Saved conversations and per-user glossaries (e.g. clinic terms). Only stored when the user chooses to save |
| **Hosting** | Live demo URL for judges |

## Privacy
- On-device first. Nothing is sent to the cloud for a turn unless the users agree on screen.
- Conversations are not saved unless "Save conversation" is turned on.
- The on-device/cloud badge on every message makes it obvious where data went.

## MVP features
1. Two-sided conversation screen (left/right speaker, each with a language).
2. Push-to-talk per side → speech-to-text → hybrid translation → spoken output.
3. Original and translated text shown together, with the on-device/cloud badge and timing.
4. Context memory panel: the entities it knows and what "it/she/that" resolved to.
5. Consent-based cloud escalation for low confidence or unsupported languages.
6. Works offline once Nano is downloaded.
7. Remote Config–driven prompts and threshold; Auth + Firestore for saved history.

**Stretch:** cloud Gemini TTS voices, a bilingual end-of-conversation summary, a
per-organization glossary.

## Demo script (≤ 3 minutes)
1. **0:00 – Problem (20 s).** A front desk and a patient who don't share a language; why
   context and privacy matter.
2. **0:20 – On-device conversation (60 s).** English ↔ Spanish.
   - A: "My daughter has had a fever since Monday." → B: "Has **she** taken anything for
     **it**?" The memory panel shows *she = daughter, it = fever*. All on-device.
3. **1:20 – Offline (30 s).** Turn Wi-Fi off; the conversation keeps going, still on-device.
4. **1:50 – Hybrid escalation (40 s).** Back online, a Ukrainian- or Arabic-speaking
   visitor arrives. These languages aren't available on-device, so a consent prompt
   appears and the turns come back from the cloud, with the same context memory.
5. **2:30 – Wrap (30 s).** Saved history (Firestore), Remote Config tweak, architecture
   slide: one SDK, on-device first, cloud when needed.

## Risks and checks
| Risk | Check / mitigation |
|---|---|
| Gemini Nano supports only a few languages on-device | **Checked 2026-11-27:** on-device supports **de, en, es, fr, ja**; ru, zh, ar, uk are unavailable. Chrome **aborts** a request that declares an unsupported language, so the app routes by language list (from Remote Config): both languages supported → hybrid on-device; otherwise → straight to cloud, after consent |
| On-device token limit | Keep the summary short (~150 words) and send only the last 2–3 turns |
| Web Speech API accuracy and offline support vary by browser | Demo in Chrome; offer typing as a fallback |
| On-device translation quality | Confidence score + consent-based cloud re-run |
| Judges without Nano | Hosted app still works through cloud fallback; badge explains it |

## Submission checklist
- [x] Public repo, Apache-2.0 license visible in About
- [x] Firebase AI Logic imported and called at runtime
- [x] App Check
- [ ] Remote Config, Auth, Firestore wired in
- [ ] Hosted on Firebase Hosting
- [ ] README: value proposition, how AI Logic is used, setup
- [ ] Demo video ≤ 3 min on YouTube, English
- [ ] Devpost description: AI Logic usage, features, value proposition
