# Hybridge demo video script (target 2:45, limit 3:00)

Narration is in the right column; read it at a calm pace. Bold text in the left column
is what's on screen. About 380 words of narration, which fits in 2:45 with the pauses.

## Before you record
- [ ] Chrome on the laptop, with Gemini Nano downloaded (the "Enable on-device model"
      button is not showing).
- [ ] Open the live app: https://buildhybridai-mr007.web.app. Allow the microphone.
- [ ] Do one warm-up turn in English and Spanish, then press the reset button, so the
      model is loaded.
- [ ] Windows has a Spanish voice installed (for the offline part): Settings → Time &
      language → Speech → Add voices.
- [ ] Second tab: Firebase console → Remote Config, with `tts_voice_by_language` open
      for editing (for example, ready to change `Charon` to `Algieba`).
- [ ] Quiet room, notifications off, screen recording at 1080p, system audio recorded
      (so the voice is heard).

## Script

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:20 | **Title card or your face**, then the app with both sides on "Select language" | At a clinic front desk, staff talk every day with people who don't share their language. These conversations are sensitive, the Wi-Fi is unreliable, and translating "she" or "it" wrong can matter. This is Hybridge. |
| 0:20–0:35 | **Pick English on the left, Spanish on the right.** The flag colours fade in. | Two people, one laptop. Each person gets half the screen and picks their language. |
| 0:35–0:55 | **Right side: type** `Mi hija tiene fiebre desde el lunes.` and press Enter. The English appears on the left and is read aloud. Point at the green **On-device** marker. | The patient types, or talks, in Spanish. The translation appears on the other side and is spoken. The green dot means it ran on-device, with Gemini Nano in Chrome, through Firebase AI Logic's hybrid inference. Nothing left the laptop. |
| 0:55–1:20 | **Left side: tap and say** "Has she taken anything for it?" Tap again. The Spanish appears: "¿Ha tomado algo para la fiebre?" | Now the staff member asks: "Has she taken anything for it?" Notice that "it" became "la fiebre", the fever. Hybridge translates the conversation, not single sentences. It keeps a rolling memory of who and what was mentioned. |
| 1:20–1:45 | **Turn Wi-Fi off** (show the icon). Type or say one more turn in each direction. Still **On-device**; the voice is the browser's built-in one. | Now the Wi-Fi drops. The conversation keeps going: translation stays on-device, and the voice falls back to the browser's offline voice. |
| 1:45–2:15 | **Wi-Fi back on. Switch the right side to Ukrainian.** Type or say a turn. The blue **Cloud** marker appears; the natural voice reads Ukrainian. | Back online, a Ukrainian-speaking visitor arrives. Ukrainian isn't available on-device, so the same SDK routes this turn to Gemini in the cloud, with no prompt and no break in the conversation. The blue dot shows it ran in the cloud, and Gemini TTS reads it in a natural voice. |
| 2:15–2:35 | **Firebase console tab:** change the voice in `tts_voice_by_language`, publish. **Back to the app:** the "Live update" pill appears. Speak a turn with the new voice. | Everything that matters is in Remote Config: the cloud model, the on-device language list, and the voices. With real-time updates, I change a voice in the console and the running app picks it up in seconds, with no reload. |
| 2:35–2:50 | **Architecture slide** (one SDK, on-device first, cloud for coverage and voice), or the app again | One SDK. On-device first, for privacy, speed and offline use. The cloud when a language, the model or the voice needs it. And App Check protecting every call. |
| 2:50–3:00 | **App with the conversation**, then the live URL and repo | Hybridge: private, context-aware translation for the people who need it most. Thanks for watching. |

## Tips
- If a turn is slow or fails, keep recording, press reset, and redo just that part;
  cut it in editing.
- If you run long, shorten the Remote Config part first. The on-device, context and
  cloud parts are what the judges score most (hybrid use).
- Upload to YouTube as **Public** or **Unlisted**, in English, and paste the link into
  Devpost.
