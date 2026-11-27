import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../firebase";

// Gemini Developer API backend; limited-use App Check tokens give replay protection.
export const ai = getAI(app, {
  backend: new GoogleAIBackend(),
  useLimitedUseAppCheckTokens: true,
});

// The cloud model name comes from Remote Config.
export { cloudModel } from "../remoteConfig";
