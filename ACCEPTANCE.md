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
| B2 | Chess-clock push-to-talk: tap to start, tap to finish; other side locked meanwhile | 🟡 |
| B3 | Each side has a talk-time clock that runs only while that side talks | 🟡 |
| B4 | Live transcript while talking; typing fallback per side | 🟡 |
| B5 | Translation appears on the other side, large, with the original underneath | 🟡 |
| B6 | Translation is read aloud in the listener's language | 🟡 |
| B7 | "New conversation" clears feeds, clocks, memory and cloud consent | 🟡 |

## C. Hybrid AI
| # | Criterion | Status |
|---|---|---|
| C1 | Both languages in the on-device list + Nano ready → `PREFER_ON_DEVICE`, ⚡ badge | 🟡 |
| C2 | Unsupported language or Nano not ready → consent dialog → `ONLY_IN_CLOUD`, ☁️ badge | 🟡 |
| C3 | On-device confidence below threshold → offer cloud re-check, badge says "re-checked" | 🟡 |
| C4 | Declining consent → turn not sent anywhere, bubble says so | 🟡 |
| C5 | Structured JSON output on both backends (translation, references, entities, summary, confidence) | 🟡 |
| C6 | Context memory (summary + entities + last 3 turns) inside each prompt; memory panel shows it | 🟡 |
| C7 | "She/it" style references shown as chips, e.g. `she → daughter` | 🟡 |
| C8 | Works with Wi-Fi off once Nano is downloaded (typing input at minimum) | 👤 test |

## D. Firebase products
| # | Criterion | Status |
|---|---|---|
| D1 | Remote Config: cloud model, on-device language list, confidence threshold, with in-app defaults | 🟡 |
| D2 | Remote Config template in repo, deployable with `firebase deploy --only remoteconfig` | ✅ dry-run passed |
| D3 | Auth: anonymous sign-in on start; optional Google sign-in that keeps the same data | 🟡 |
| D4 | Firestore: opt-in "Save conversation" stores turns under `users/{uid}/conversations` | 🟡 |
| D5 | Firestore offline cache, so saving works without a connection and syncs later | 🟡 |
| D6 | History view lists saved conversations | 🟡 |
| D7 | Security rules: a user can only read/write their own conversations, with size limits | ✅ compiles (dry-run) |

## E. Quality
| # | Criterion | Status |
|---|---|---|
| E1 | `npm run build` passes (type-check + bundle) | ✅ |
| E2 | No secrets committed (`.env.local` ignored) | ✅ |
| E3 | App still works (cloud only) without Nano, Auth or Firestore available | 🟡 |

## F. Speed and voice
| # | Criterion | Status |
|---|---|---|
| F1 | Translation streams into the bubble; first words within ~1–2 s on-device (hardware-dependent) | 🟡 |
| F2 | Cloud translation done in ~2 s (measured server-side: 1.0–1.1 s + 0.6 s App Check) | 🟡 server ✅, browser untested |
| F3 | Memory notes (chips, summary, people & things) update in the background without blocking the next turn | 🟡 |
| F4 | Low on-device confidence shows a "re-check ☁️" button instead of blocking | 🟡 |
| F5 | 🔊 Natural voice (Gemini TTS via AI Logic, opt-in) reads every language incl. Ukrainian/Arabic | 🟡 API ✅ (uk-UA audio returned), browser untested |
| F6 | Without natural voice: browser voice; if none exists for the language, a hint says so | 🟡 |

## 👤 Ryan's checklist (when back)
1. Run the test script in `opinion-on-this-plan.md` / the chat (EN ↔ ES, then Ukrainian).
2. Firebase console → Authentication → Sign-in method → enable **Anonymous** and **Google**.
3. Firebase console → Authentication → Settings → Authorized domains: confirm `localhost` and the hosting domain.
4. Deploy backend config: `npx firebase-tools deploy --only firestore:rules,remoteconfig`.
5. Deploy the app: `npm run deploy`.
6. Push: `git push`.
