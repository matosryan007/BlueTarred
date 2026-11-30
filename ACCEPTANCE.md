# BlueTarred: acceptance criteria

Status: ✅ done & verified · 🟡 built, needs a check by Ryan · ⬜ not started · 👤 Ryan only

## A. Hackathon requirements
| # | Criterion | Status |
|---|---|---|
| A1 | Public GitHub repo with Apache-2.0 license shown in About | ✅ |
| A2 | Firebase AI Logic imported and called at runtime (`src/ai/translate.ts`) | ✅ |
| A3 | App Check initialized before AI calls (debug token on localhost) | ✅ |
| A4 | Hosted URL on Firebase Hosting | 👤 `npm run deploy` |
| A5 | README: value proposition, AI Logic usage, setup, architecture | ✅ |
| A6 | Demo video ≤ 3 min on YouTube, English | 👤 |
| A7 | Devpost text: AI Logic usage, features, value proposition | 🟡 draft in `SUBMISSION.md` |

## B. Conversation screen
| # | Criterion | Status |
|---|---|---|
| B1 | Split screen: one language per side, selectable | 🟡 |
| B2 | The whole side is the control: tap to start talking, tap again to finish; other side locked meanwhile | 🟡 browser ✅ (start/stop states), real mic untested |
| B3 | Each side has a Talk / Text switch (remembered); Text mode shows a type box and tapping the side focuses it | ✅ checked in browser |
| B4 | Live transcript while talking; Talk is disabled when the browser has no speech input | 🟡 |
| B5 | Translation appears on the other side, large (no original text underneath) | 🟡 |
| B6 | Translation is read aloud in the listener's language | 🟡 |
| B7 | ↺ next to "Conversation history" in the top bar clears the conversation (see D4); no middle panel | 🟡 |

## C. Hybrid AI
| # | Criterion | Status |
|---|---|---|
| C1 | Both languages in the on-device list + Nano ready → `PREFER_ON_DEVICE`, ⚡ badge | 🟡 |
| C2 | Unsupported language or Nano not ready → straight to `ONLY_IN_CLOUD` (no prompt), ☁️ badge | 🟡 |
| C3 | On-device confidence below threshold → offer cloud re-check, badge says "re-checked" | 🟡 |
| C4 | (Removed) No cloud consent prompt, for fluency; the badge provides transparency | ✅ |
| C5 | Structured JSON output on both backends (translation, references, entities, summary, confidence) | 🟡 |
| C6 | Context memory (summary + entities + last 3 turns) inside each prompt (not shown on screen; chips on messages show resolved references) | 🟡 |
| C7 | "She/it" style references shown as chips, e.g. `she → daughter` | 🟡 |
| C8 | Works with Wi-Fi off once Nano is downloaded (typing input at minimum) | 👤 test |

## D. Firebase products
| # | Criterion | Status |
|---|---|---|
| D1 | Remote Config: cloud model, on-device language list, confidence threshold, with in-app defaults | 🟡 |
| D2 | Remote Config template in repo, deployable with `firebase deploy --only remoteconfig` | ✅ dry-run passed |
| D3 | No accounts, no saving, no history (dropped by design: plug-and-play small talk) | ✅ removed |
| D4 | ↺ clears feeds and memory; auto-clear after 5 min of silence; language change does NOT clear | 🟡 |
| D7 | Firestore rules fully closed (nothing is stored) | 🟡 deploy |

## E. Quality
| # | Criterion | Status |
|---|---|---|
| E1 | `npm run build` passes (type-check + bundle) | ✅ |
| E2 | No secrets committed (`.env.local` ignored) | ✅ |
| E3 | App still works (cloud only) without Nano | 🟡 |

## F. Speed and voice
| # | Criterion | Status |
|---|---|---|
| F1 | Translation streams into the bubble; first words within ~1–2 s on-device (hardware-dependent) | 🟡 |
| F2 | Cloud translation done in ~2 s (measured server-side: 1.0–1.1 s + 0.6 s App Check) | 🟡 server ✅, browser untested |
| F3 | Memory notes (chips, summary, people & things) update in the background without blocking the next turn | 🟡 |
| F4 | Low on-device confidence shows a "re-check ☁️" button instead of blocking | 🟡 |
| F5 | Natural voice (Gemini TTS via AI Logic) is the only voice and reads every language incl. Ukrainian/Arabic | 🟡 API ✅ (uk-UA audio returned), browser untested |
| F6 | No browser-voice fallback; offline or on a TTS error, a hint says the translation isn't spoken | 🟡 |

## 👤 Ryan's checklist (when back)
1. Run the test script in `opinion-on-this-plan.md` / the chat (EN ↔ ES, then Ukrainian).
2. Deploy backend config: `npx firebase-tools deploy --only firestore:rules,remoteconfig`.
3. Deploy the app: `npm run deploy`.
4. Push: `git push`.
