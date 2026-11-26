# BlueTarred

Hybrid AI web app for **#BuildHybridAI 2026**, built with **Firebase AI Logic**.
Prompts run on-device with **Gemini Nano** in Chrome when it's available, and fall back
to cloud Gemini (`gemini-3.5-flash-lite`) when it isn't. Each answer shows whether it ran
**⚡ on-device** or **☁️ in the cloud**, with timing.

## How it uses Firebase AI Logic

- `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`
- `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, inCloudParams: { model } })`
- `model.initializeDeviceModel()` downloads Gemini Nano after a user click
- `response.inferenceSource` tells the UI where inference happened
- **App Check** (reCAPTCHA, debug token on localhost) protects every request

See [src/ai/model.ts](src/ai/model.ts), [src/ai/device.ts](src/ai/device.ts) and [src/firebase.ts](src/firebase.ts).

## Run locally

Requirements: Node 20+, desktop Chrome 139+.

1. Enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart Chrome
   (optional: without it the app uses the cloud).
2. Install and start:
   ```bash
   npm install
   cp .env.example .env.local   # optional: add a registered App Check debug token
   npm run dev
   ```
3. Open http://localhost:5173. On first run with no token set, copy the App Check debug
   token from the browser console and register it in Firebase console → App Check →
   Manage debug tokens.
4. Click **Enable on-device model**, then **Generate**. Use the mode dropdown to compare
   on-device and cloud.

## Deploy

```bash
npm run deploy   # builds and deploys to Firebase Hosting
```

## License

[Apache 2.0](LICENSE)
