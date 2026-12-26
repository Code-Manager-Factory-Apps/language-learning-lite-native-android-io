import type { Locale, SpeechCapability, SpeechPort } from "../core/contracts";
import { BrowserSpeechAdapter } from "./web";

/** Host implementations must use OS-local engines and temporary, app-private recordings. */
export interface NativeSpeechBridge {
  probe(locale: Locale): Promise<SpeechCapability>;
  speak(text: string, locale: Locale): Promise<void>;
  startCapture(): Promise<void>;
  stopCapture(): Promise<Blob | undefined>;
  replayTake(): Promise<void>;
  transcribeLocally(locale: Locale): Promise<string | undefined>;
  dispose(): Promise<void>;
}

export interface SpeechPortOptions {
  native?: boolean;
  bridge?: NativeSpeechBridge;
  browser?: BrowserSpeechAdapter;
}

/** Native selection is gated by Tauri's runtime marker; ordinary HTTPS uses browser APIs only. */
export function createSpeechPort(options: SpeechPortOptions = {}): SpeechPort {
  const native = options.native ?? (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window);
  if (native && options.bridge) return new NativeSpeechAdapter(options.bridge);
  return options.browser ?? new BrowserSpeechAdapter();
}

class NativeSpeechAdapter implements SpeechPort {
  constructor(private readonly bridge: NativeSpeechBridge) {}
  capability(locale: Locale) { return this.bridge.probe(locale); }
  speak(text: string, locale: Locale) { return this.bridge.speak(text, locale); }
  startCapture() { return this.bridge.startCapture(); }
  stopCapture() { return this.bridge.stopCapture(); }
  replayTake() { return this.bridge.replayTake(); }
  transcribeLocally(locale: Locale) { return this.bridge.transcribeLocally(locale); }
  dispose() { return this.bridge.dispose(); }
}
