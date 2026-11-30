# Hybridge: acceptance criteria

Status: Done = done & verified · Check = built, needs a check by Ryan · Ryan = Ryan only

## A. Hackathon requirements
| # | Criterion | Status |
|---|---|---|
| A1 | Public GitHub repo with Apache-2.0 license shown in About | Done |
| A2 | Firebase AI Logic imported and called at runtime (`src/ai/translate.ts`) | Done |
| A3 | App Check initialized before AI calls (debug token on localhost) | Done |
| A4 | Hosted URL on Firebase Hosting | Ryan `npm run deploy` |
| A5 | README: value proposition, AI Logic usage, setup, architecture | Done |
| A6 | Demo video ≤ 3 min on YouTube, English | Ryan |
| A7 | Devpost text: AI Logic usage, features, value proposition | Check draft in `SUBMISSION.md` |

## B. Conversation screen
| # | Criterion | Status |
|---|---|---|
| B1 | Split screen: one language per side, selectable | Check |
| B2 | The whole side is the control: tap to start talking, tap again to finish; other side locked meanwhile | Check: browser done (start/stop states), real mic untested |
| B3 | Each side has a Talk / Text switch (remembered); Text mode shows a type box and tapping the side focuses it | Done checked in browser |
| B4 | Live transcript while talking; Talk is disabled when the browser has no speech input | Check |
| B5 | Translation appears on the other side, large (no original text underneath) | Check |
| B6 | Translation is read aloud in the listener's language | Check |
| B7 | ↺ next to "Conversation history" in the top bar clears the conversation (see D4); no middle panel | Check |

## C. Hybrid AI
| # | Criterion | Status |
|---|---|---|
| C1 | Both languages in the on-device list + Nano ready → `PREFER_ON_DEVICE`, On-device badge | Check |
| C2 | Unsupported language or Nano not ready → straight to `ONLY_IN_CLOUD` (no prompt), Cloud badge | Check |
| C3 | On-device confidence below threshold → offer cloud re-check, badge says "re-checked" | Check |
| C4 | (Removed) No cloud consent prompt, for fluency; the badge provides transparency | Done |
| C5 | Structured JSON output on both backends (translation, references, entities, summary, confidence) | Check |
| C6 | Context memory (summary + entities + last 3 turns) inside each prompt (not shown on screen; chips on messages show resolved references) | Check |
| C7 | "She/it" style references shown as chips, e.g. `she → daughter` | Check |
| C8 | Works with Wi-Fi off once Nano is downloaded (typing input at minimum) | Ryan test |

## D. Firebase products
| # | Criterion | Status |
|---|---|---|
| D1 | Remote Config: cloud model, on-device language list, confidence threshold, with in-app defaults | Check |
| D2 | Remote Config template in repo, deployable with `firebase deploy --only remoteconfig` | Done dry-run passed |
| D3 | No accounts, no saving, no history (dropped by design: plug-and-play small talk) | Done removed |
| D4 | ↺ clears feeds and memory; auto-clear after 5 min of silence; language change does NOT clear | Check |
| D7 | Firestore rules fully closed (nothing is stored) | Check deploy |

## E. Quality
| # | Criterion | Status |
|---|---|---|
| E1 | `npm run build` passes (type-check + bundle) | Done |
| E2 | No secrets committed (`.env.local` ignored) | Done |
| E3 | App still works (cloud only) without Nano | Check |

## F. Speed and voice
| # | Criterion | Status |
|---|---|---|
| F1 | Translation streams into the bubble; first words within ~1–2 s on-device (hardware-dependent) | Check |
| F2 | Cloud translation done in ~2 s (measured server-side: 1.0–1.1 s + 0.6 s App Check) | Check: server done, browser untested |
| F3 | Memory notes (chips, summary, people & things) update in the background without blocking the next turn | Check |
| F4 | Low on-device confidence shows a "re-check in cloud" button instead of blocking | Check |
| F5 | Natural voice (Gemini TTS via AI Logic) is the only voice and reads every language incl. Ukrainian/Arabic | Check: API done (uk-UA audio returned), browser untested |
| F6 | Offline only: browser's on-device voice as fallback (prefers a local voice); if none exists for the language, a hint says so | Check |

## Ryan's checklist (when back)
1. Run the test script in `opinion-on-this-plan.md` / the chat (EN ↔ ES, then Ukrainian).
2. Deploy backend config: `npx firebase-tools deploy --only firestore:rules,remoteconfig`.
3. Deploy the app: `npm run deploy`.
4. Push: `git push`.
