import { AgentPlatformBackend, getAI, GoogleAIBackend, type AI } from "firebase/ai";
import { app } from "../firebase";
import { aiProvider, type AiProvider } from "../remoteConfig";

// Firebase AI Logic supports two Gemini API providers; Remote Config
// ("ai_provider") picks one at runtime, so switching needs no redeploy.
// - agent_platform: Agent Platform (Vertex AI) Gemini API, billed via Blaze.
// - gemini_developer: Gemini Developer API (free tier / AI Studio credits).
//
// Speed trade-off: standard (cached, reusable) App Check tokens instead of
// limited-use ones. Limited-use tokens add a ~0.6 s token exchange to EVERY
// cloud request (translation, notes and each spoken reply). App Check is still
// enforced; we give up replay protection, which the project doesn't require.
const instances = new Map<AiProvider, AI>();

export function ai(): AI {
  const provider = aiProvider();
  let inst = instances.get(provider);
  if (!inst) {
    inst = getAI(app, {
      backend:
        provider === "agent_platform"
          ? new AgentPlatformBackend("global")
          : new GoogleAIBackend(),
      useLimitedUseAppCheckTokens: false,
    });
    instances.set(provider, inst);
  }
  return inst;
}

// The cloud model name comes from Remote Config.
export { aiProvider, cloudModel } from "../remoteConfig";
