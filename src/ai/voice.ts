import { getGenerativeModel, ResponseModality, type GenerativeModel } from "firebase/ai";
import { ai, aiProvider } from "./model";
import { ttsModel } from "../remoteConfig";

/**
 * Speaks translations. Hybrid, like the translation itself:
 * - Online: a natural Gemini TTS voice through Firebase AI Logic (cloud).
 * - Offline: the browser's built-in voice (on-device), so the conversation
 *   still has sound. Only used when there's no connection.
 */

const SAMPLE_RATE = 24000;
const models = new Map<string, GenerativeModel>();

function ttsFor(voiceName: string, languageCode: string) {
  const model = ttsModel();
  const key = `${aiProvider()}:${model}:${voiceName}:${languageCode}`;
  let m = models.get(key);
  if (!m) {
    m = getGenerativeModel(ai(), {
      model,
      generationConfig: {
        responseModalities: [ResponseModality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          languageCode,
        },
      },
    });
    models.set(key, m);
  }
  return m;
}

export class Voice {
  private ctx: AudioContext | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private nextStart = 0;
  private generation = 0; // bumps on stop() so stale streams go quiet

  /** Call from a click so the browser lets us play audio later. */
  unlock() {
    if (!this.ctx) this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  stop() {
    this.generation++;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    if ("speechSynthesis" in globalThis) speechSynthesis.cancel();
  }

  /** True after the TTS request failed because the daily quota is used up. */
  quotaHit = false;

  /** Speaks text in the given language; returns false if it couldn't. */
  async say(
    text: string,
    speechLang: string,
    voiceName: string,
    languageName: string,
  ): Promise<boolean> {
    if (!text) return false;
    this.stop();
    this.quotaHit = false;
    if (!navigator.onLine) return this.sayOnDevice(text, speechLang);
    try {
      await this.sayNatural(text, speechLang, voiceName, languageName);
      return true;
    } catch (err) {
      console.warn("Natural voice failed", err);
      const msg = String((err as Error)?.message ?? err);
      this.quotaHit = /429|quota/i.test(msg);
      // The connection dropped mid-request: treat it like being offline.
      if (!navigator.onLine || /failed to fetch|network/i.test(msg)) {
        return this.sayOnDevice(text, speechLang);
      }
      return false;
    }
  }

  /** Offline fallback: the browser's built-in voice for this language, if it has one. */
  private sayOnDevice(text: string, lang: string): boolean {
    if (!("speechSynthesis" in globalThis)) return false;
    const voices = speechSynthesis.getVoices();
    const prefix = lang.slice(0, 2).toLowerCase();
    // Prefer an offline (local) voice; Chrome's "Google" voices need the network.
    const voice =
      voices.find((v) => v.localService && v.lang.toLowerCase().startsWith(prefix)) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (!voice) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.voice = voice;
    speechSynthesis.speak(u);
    return true;
  }

  private async sayNatural(text: string, lang: string, voiceName: string, languageName: string) {
    this.unlock();
    const ctx = this.ctx!;
    const gen = this.generation;
    this.nextStart = ctx.currentTime;
    // Naming the language makes the model use native pronunciation and
    // intonation instead of reading it with an English accent.
    const result = await ttsFor(voiceName, lang).generateContentStream(
      `Read this ${languageName} text aloud as a native ${languageName} speaker, ` +
        `with natural ${languageName} pronunciation and intonation, ` +
        `in a warm, calm conversational tone: ${text}`,
    );
    let gotAudio = false;
    for await (const chunk of result.stream) {
      if (gen !== this.generation) return; // stopped meanwhile
      for (const c of chunk.candidates ?? []) {
        for (const part of c.content?.parts ?? []) {
          if ("inlineData" in part && part.inlineData?.data) {
            this.queuePcm(part.inlineData.data, ctx);
            gotAudio = true;
          }
        }
      }
    }
    if (!gotAudio) throw new Error("TTS returned no audio");
  }

  private queuePcm(base64: string, ctx: AudioContext) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
    const floats = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) floats[i] = pcm[i] / 32768;

    const buf = ctx.createBuffer(1, floats.length, SAMPLE_RATE);
    buf.copyToChannel(floats, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(this.nextStart, ctx.currentTime);
    src.start(at);
    this.nextStart = at + buf.duration;
    this.sources.push(src);
    src.onended = () => (this.sources = this.sources.filter((s) => s !== src));
  }
}
