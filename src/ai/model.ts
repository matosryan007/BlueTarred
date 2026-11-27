import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../firebase";

// Gemini Developer API backend; limited-use App Check tokens give replay protection.
export const ai = getAI(app, {
  backend: new GoogleAIBackend(),
  useLimitedUseAppCheckTokens: true,
});

// Cloud model used when a turn can't (or shouldn't) run on-device.
// TODO: load from Remote Config.
export const CLOUD_MODEL = "gemini-3.5-flash-lite";
