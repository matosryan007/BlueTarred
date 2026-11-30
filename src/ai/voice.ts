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

const MIN_SENTENCE = 8;

/** Strips a leading quote mark the model sometimes adds (cleanup removes it at the end). */
const stripOpeningQuote = (s: string) => s.replace(/^\s*["“«]/, "");

/**
 * End index of the last complete sentence in text, searching from "from".
 * A sentence ends with . ! ? … or Arabic ؟ followed by a space, or with
 * CJK 。 ！ ？ (no space needed). Returns "from" if none is complete yet.
 */
function lastSentenceEnd(text: string, from: number): number {
  const re = /[.!?؟…]+["”»')\]]*\s+|[。！？]+/g;
  re.lastIndex = from;
  let end = from;
  for (let m = re.exec(text); m; m = re.exec(text)) end = m.index + m[0].length;
  return end;
}

/** The browser's voice list; Chrome fills it in shortly after page load. */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    window.setTimeout(done, 1500);
  });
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
    this.nextStart = 0;
    // Only cancel when something is playing: in Chrome, cancel() right before
    // speak() can make the next utterance silently drop.
    if ("speechSynthesis" in globalThis && (speechSynthesis.speaking || speechSynthesis.pending)) {
      speechSynthesis.cancel();
    }
  }

  /** True after a TTS request failed because the daily quota is used up. */
  quotaHit = false;

  /**
   * Speaks a translation while it is still being written, sentence by
   * sentence. Call push() with the text so far as it streams in; each
   * sentence is spoken as soon as it's complete, while the rest is still
   * being translated. Call end() with the final text to speak what's left;
   * it resolves to false if any part couldn't be spoken.
   */
  begin(speechLang: string, voiceName: string, languageName: string) {
    this.stop();
    this.quotaHit = false;
    const gen = this.generation;
    let spokenUpTo = 0;
    let parts = 0;
    let chain: Promise<boolean> = Promise.resolve(true);

    const speak = (sentence: string) => {
      parts++;
      // The audio request starts right away (overlapping the previous
      // sentence's playback); playback itself stays in order.
      const audio = this.requestAudio(sentence, speechLang, voiceName, languageName);
      chain = chain.then(async (ok) => (await this.play(audio, sentence, speechLang, gen)) && ok);
    };

    return {
      push: (soFar: string) => {
        const text = stripOpeningQuote(soFar);
        const end = lastSentenceEnd(text, spokenUpTo);
        const sentence = text.slice(spokenUpTo, end).trim();
        // Very short pieces ("Dr.", "Ok.") wait to be joined with the next sentence.
        if (sentence.length < MIN_SENTENCE) return;
        spokenUpTo = end;
        speak(sentence);
      },
      end: async (full: string): Promise<boolean> => {
        const rest = stripOpeningQuote(full).slice(spokenUpTo).trim();
        spokenUpTo = Number.MAX_SAFE_INTEGER;
        if (rest) speak(rest);
        const ok = await chain;
        return ok && parts > 0;
      },
    };
  }

  /** Starts the natural-voice request for one sentence (null when offline). */
  private requestAudio(text: string, lang: string, voiceName: string, languageName: string) {
    if (!navigator.onLine) return null;
    this.unlock();
    // Naming the language makes the model use native pronunciation and
    // intonation instead of reading it with an English accent.
    const p = ttsFor(voiceName, lang).generateContentStream(
      `Read this ${languageName} text aloud as a native ${languageName} speaker, ` +
        `with natural ${languageName} pronunciation and intonation, ` +
        `in a warm, calm conversational tone: ${text}`,
    );
    p.catch(() => {}); // handled in play(); avoids an "unhandled rejection" warning meanwhile
    return p;
  }

  /** Plays one sentence after the ones before it; false if it couldn't be spoken. */
  private async play(
    audio: ReturnType<Voice["requestAudio"]>,
    text: string,
    lang: string,
    gen: number,
  ): Promise<boolean> {
    if (gen !== this.generation) return true; // stopped meanwhile
    if (!audio) return this.sayOnDevice(text, lang);
    try {
      const result = await audio;
      const ctx = this.ctx!;
      let gotAudio = false;
      for await (const chunk of result.stream) {
        if (gen !== this.generation) return true;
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
      return true;
    } catch (err) {
      if (gen !== this.generation) return true;
      console.warn("Natural voice failed", err);
      const msg = String((err as Error)?.message ?? err);
      if (/429|quota/i.test(msg)) this.quotaHit = true;
      // The connection dropped mid-request: treat it like being offline.
      if (!navigator.onLine || /failed to fetch|network/i.test(msg)) {
        return this.sayOnDevice(text, lang);
      }
      return false;
    }
  }

  /**
   * Offline fallback: the system's built-in (local) voice for this language.
   * Resolves when the sentence has been spoken; false if there is no local
   * voice for the language or the browser couldn't speak it.
   */
  private async sayOnDevice(text: string, lang: string): Promise<boolean> {
    if (!("speechSynthesis" in globalThis)) return false;
    const prefix = lang.slice(0, 2).toLowerCase();
    // Only local voices work offline; Chrome's "Google" voices need the
    // network and fail silently without it.
    const voice = (await loadVoices()).find(
      (v) => v.localService && v.lang.toLowerCase().startsWith(prefix),
    );
    if (!voice) {
      console.warn(`No offline voice for ${lang} on this device`);
      return false;
    }
    return new Promise<boolean>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice.lang;
      u.voice = voice;
      // Safety net: Chrome sometimes never fires "end".
      const timer = window.setTimeout(() => resolve(true), 2000 + text.length * 150);
      u.onend = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      u.onerror = (e) => {
        window.clearTimeout(timer);
        console.warn("Offline voice failed", e.error);
        resolve(e.error === "interrupted" || e.error === "canceled"); // stopped on purpose
      };
      speechSynthesis.speak(u);
    });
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
