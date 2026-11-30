import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../firebase";

// Gemini Developer API backend, protected by App Check.
// Speed trade-off: standard (cached, reusable) App Check tokens instead of
// limited-use ones. Limited-use tokens add a ~0.6 s token exchange to EVERY
// cloud request (translation, notes and each spoken reply). App Check is still
// enforced; we give up replay protection, which the project doesn't require.
export const ai = getAI(app, {
  backend: new GoogleAIBackend(),
  useLimitedUseAppCheckTokens: false,
});

// The cloud model name comes from Remote Config.
export { cloudModel } from "../remoteConfig";
