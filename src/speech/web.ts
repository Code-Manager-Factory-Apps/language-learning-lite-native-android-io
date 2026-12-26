import type { Locale, SpeechCapability, SpeechPort } from "../core/contracts";

const LANGUAGE_TAG: Record<Locale, string> = { "es-ES": "es-ES", "fr-FR": "fr-FR", "de-DE": "de-DE" };

/** HTTPS browser implementation. Browser speech recognition is intentionally disabled because
 * the Web Speech API does not guarantee local processing. Recording never leaves this page. */
export class BrowserSpeechAdapter implements SpeechPort {
  private stream?: MediaStream;
  private recorder?: MediaRecorder;
  private chunks: BlobPart[] = [];
  private take?: Blob;
  private objectUrl?: string;
  private activeAudio?: HTMLAudioElement;
  private disposed = false;

  async capability(locale: Locale): Promise<SpeechCapability> {
    const voices = typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis.getVoices()
      : [];
    const tag = LANGUAGE_TAG[locale].toLowerCase();
    return {
      locale,
      playback: voices.some((voice) => voice.localService && (voice.lang.toLowerCase() === tag || voice.lang.toLowerCase().startsWith(`${tag}-`)))
        ? "device"
        : "unavailable",
      recognition: "unavailable",
    };
  }

  async speak(text: string, locale: Locale): Promise<void> {
    this.assertLive();
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      throw new Error("This device has no speech voice available. Install a Spanish voice in system settings.");
    }
    const available = await this.capability(locale);
    if (available.playback === "unavailable") {
      throw new Error(`No ${locale} device voice is installed. Add one in system speech settings, then try again.`);
    }
    window.speechSynthesis.cancel();
    await new Promise<void>((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANGUAGE_TAG[locale];
      utterance.onend = () => resolve();
      utterance.onerror = (event) => reject(new Error(event.error === "canceled" ? "Speech was interrupted." : "Device speech could not play."));
      window.speechSynthesis.speak(utterance);
    });
  }

  async startCapture(): Promise<void> {
    this.assertLive();
    if (this.recorder?.state === "recording") throw new Error("A recording is already in progress.");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new Error("Microphone recording is unavailable in this browser.");
    }
    if (!window.isSecureContext) throw new Error("Microphone access requires HTTPS or localhost.");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")) {
        throw new Error("Microphone access was denied. Allow it in site settings to record a take.");
      }
      if (error instanceof DOMException && error.name === "NotFoundError") throw new Error("No microphone was found.");
      throw new Error("Could not start the microphone. Check whether another app is using it and try again.");
    }
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (event) => { if (event.data.size) this.chunks.push(event.data); };
    this.recorder.start();
  }

  async stopCapture(): Promise<Blob | undefined> {
    const recorder = this.recorder;
    if (!recorder || recorder.state !== "recording") return undefined;
    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.recorder = undefined;
    this.take = this.chunks.length ? new Blob(this.chunks, { type: recorder.mimeType || "audio/webm" }) : undefined;
    this.chunks = [];
    return this.take;
  }

  async replayTake(): Promise<void> {
    this.assertLive();
    if (!this.take) throw new Error("Record a take first.");
    this.releaseObjectUrl();
    this.objectUrl = URL.createObjectURL(this.take);
    const audio = new Audio(this.objectUrl);
    this.activeAudio = audio;
    const ended = new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
    });
    try { await audio.play(); }
    catch { throw new Error("The take could not play. Try recording again."); }
    await ended;
    if (this.activeAudio === audio) this.activeAudio = undefined;
    this.releaseObjectUrl();
  }

  async transcribeLocally(_locale: Locale): Promise<string | undefined> { return undefined; }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    if (this.recorder?.state === "recording") this.recorder.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.activeAudio?.pause();
    this.activeAudio = undefined;
    this.releaseObjectUrl();
    this.take = undefined;
    this.chunks = [];
    this.recorder = undefined;
    this.stream = undefined;
  }

  private releaseObjectUrl() {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = undefined;
  }
  private assertLive() { if (this.disposed) throw new Error("Speech session has ended."); }
}
