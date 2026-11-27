// Speech in/out with browser APIs (not AI Logic): Web Speech API for
// speech-to-text, speechSynthesis for text-to-speech.

/* eslint-disable @typescript-eslint/no-explicit-any */
const SR: any =
  (globalThis as any).SpeechRecognition ??
  (globalThis as any).webkitSpeechRecognition;

export const canListen = Boolean(SR);

/** Push-to-talk recognizer: start() on first tap, stop() on second. */
export class Listener {
  private rec: any = null;
  private finalText = "";
  private interim = "";
  private stopping = false;
  private ended: Promise<void> = Promise.resolve();
  /** True when Chrome transcribes on-device instead of on Google servers. */
  local = false;
  error: string | null = null;

  async start(lang: string, onText: (text: string) => void) {
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    this.local = await tryLocal(rec, lang);
    this.finalText = "";
    this.interim = "";
    this.stopping = false;
    this.error = null;

    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.finalText += r[0].transcript + " ";
        else interim += r[0].transcript;
      }
      this.interim = interim;
      onText((this.finalText + interim).trim());
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.error = e.error;
      this.stopping = true;
    };
    this.ended = new Promise<void>((resolve) => {
      rec.onend = () => {
        // Chrome ends sessions after a pause; keep listening until the 2nd tap.
        if (this.stopping) return resolve();
        try {
          rec.start();
        } catch {
          resolve();
        }
      };
    });
    rec.start();
    this.rec = rec;
  }

  async stop(): Promise<string> {
    if (!this.rec) return "";
    this.stopping = true;
    this.rec.stop();
    await this.ended;
    this.rec = null;
    return (this.finalText + this.interim).trim();
  }
}

/** Uses Chrome's on-device speech recognition when the language pack is installed. */
async function tryLocal(rec: any, lang: string): Promise<boolean> {
  if (!("processLocally" in rec) || typeof SR.available !== "function") {
    return false;
  }
  try {
    const status = await SR.available({ langs: [lang], processLocally: true });
    if (status === "available") {
      rec.processLocally = true;
      return true;
    }
  } catch {
    /* not supported */
  }
  return false;
}

export function speak(text: string, lang: string) {
  if (!("speechSynthesis" in globalThis) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const prefix = lang.slice(0, 2).toLowerCase();
  const voice = speechSynthesis
    .getVoices()
    .find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if ("speechSynthesis" in globalThis) speechSynthesis.cancel();
}
