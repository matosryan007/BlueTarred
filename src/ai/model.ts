import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
} from "firebase/ai";
import { app } from "../firebase";

// Gemini Developer API backend; limited-use App Check tokens give replay protection.
const ai = getAI(app, {
  backend: new GoogleAIBackend(),
  useLimitedUseAppCheckTokens: true,
});

// Cloud fallback model. Later: load this from Remote Config.
export const CLOUD_MODEL = "gemini-3.5-flash-lite";

export type Mode = (typeof InferenceMode)[keyof typeof InferenceMode];
export const MODES: Mode[] = [
  InferenceMode.PREFER_ON_DEVICE,
  InferenceMode.ONLY_ON_DEVICE,
  InferenceMode.PREFER_IN_CLOUD,
  InferenceMode.ONLY_IN_CLOUD,
];

const cache = new Map<Mode, GenerativeModel>();

/** One hybrid model per inference mode, created lazily. */
export function modelFor(mode: Mode): GenerativeModel {
  let model = cache.get(mode);
  if (!model) {
    model = getGenerativeModel(ai, {
      mode,
      inCloudParams: { model: CLOUD_MODEL },
    });
    cache.set(mode, model);
  }
  return model;
}

export interface RunResult {
  source: "on_device" | "in_cloud" | "unknown";
  ms: number;
}

/** Streams a single-turn prompt, calling onChunk with each piece of text. */
export async function runPrompt(
  mode: Mode,
  prompt: string,
  onChunk: (text: string) => void,
): Promise<RunResult> {
  const start = performance.now();
  const result = await modelFor(mode).generateContentStream(prompt);
  for await (const chunk of result.stream) {
    onChunk(chunk.text());
  }
  const response = await result.response;
  const src = response.inferenceSource;
  return {
    source:
      src === InferenceSource.ON_DEVICE
        ? "on_device"
        : src === InferenceSource.IN_CLOUD
          ? "in_cloud"
          : "unknown",
    ms: Math.round(performance.now() - start),
  };
}
