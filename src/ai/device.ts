import { getGenerativeModel, InferenceMode } from "firebase/ai";
import { ai, cloudModel } from "./model";

// Chrome's built-in Prompt API (Gemini Nano). Not in TS's DOM lib yet.
declare global {
  // eslint-disable-next-line no-var
  var LanguageModel:
    | { availability(): Promise<DeviceStatus> }
    | undefined;
}

export type DeviceStatus =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable"
  | "unsupported";

/** Checks whether Gemini Nano can run in this browser. */
export async function deviceStatus(): Promise<DeviceStatus> {
  if (typeof globalThis.LanguageModel === "undefined") return "unsupported";
  try {
    return await globalThis.LanguageModel.availability();
  } catch {
    return "unavailable";
  }
}

/**
 * Downloads / loads Gemini Nano. Must be called from a user gesture
 * (e.g. a button click) or Chrome will refuse to start the download.
 */
export async function initDevice(onProgress: (fraction: number) => void) {
  const model = getGenerativeModel(ai(), {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: { model: cloudModel() },
  });
  await model.initializeDeviceModel(onProgress);
}
