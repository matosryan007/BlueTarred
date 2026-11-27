import { getGenerativeModel, ResponseModality, type GenerativeModel } from "firebase/ai";
import { ai } from "./model";
import { ttsModel } from "../remoteConfig";

/**
 * Speaks translations. Natural voice = Gemini TTS through Firebase AI Logic
 * (cloud, opt-in). Fallback = the browser's built-in voice (on-device).
 */
export type Spoken = "natural" | "browser" | "none";

const SAMPLE_RATE = 24000;
const models = new Map<string, GenerativeModel>();

function ttsFor(voiceName: string, languageCode: string) {
  const model = ttsModel();
  const key = `${model}:${voiceName}:${languageCode}`;
  let m = models.get(key);
  if (!m) {
    m = getGenerativeModel(ai, {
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
  natural = false;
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

  /** Speaks text in the given language; returns which voice was used. */
  async say(text: string, speechLang: string, voiceName: string): Promise<Spoken> {
    if (!text) return "none";
    this.stop();
    if (this.natural && navigator.onLine) {
      try {
        await this.sayNatural(text, speechLang, voiceName);
        return "natural";
      } catch (err) {
        console.warn("Natural voice failed; using browser voice", err);
      }
    }
    return this.sayBrowser(text, speechLang) ? "browser" : "none";
  }

  private async sayNatural(text: string, lang: string, voiceName: string) {
    this.unlock();
    const ctx = this.ctx!;
    const gen = this.generation;
    this.nextStart = ctx.currentTime;
    const result = await ttsFor(voiceName, lang).generateContentStream(
      `Say this naturally, in a warm, calm conversational tone: ${text}`,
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

  /** Built-in voice; returns false if this browser has no voice for the language. */
  private sayBrowser(text: string, lang: string): boolean {
    if (!("speechSynthesis" in globalThis)) return false;
    const prefix = lang.slice(0, 2).toLowerCase();
    const voice = speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (!voice) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.voice = voice;
    speechSynthesis.speak(u);
    return true;
  }
}
