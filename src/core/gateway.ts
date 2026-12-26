import type { NativeCommands } from "./contracts";

const COMMANDS = new Set<keyof NativeCommands>(["load_state", "save_state"]);

export function isNativeRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** The only module allowed to load Tauri APIs or invoke native commands. */
export async function nativeInvoke<K extends keyof NativeCommands>(
  command: K,
  args: NativeCommands[K]["args"],
): Promise<NativeCommands[K]["result"]> {
  if (!COMMANDS.has(command)) throw new Error("Native command is not allowed.");
  if (!isNativeRuntime()) throw new Error("Native operation is unavailable in this browser.");
  const { invoke } = await import("@tauri-apps/api/core");
  if (!isNativeRuntime()) throw new Error("Native runtime is unavailable.");
  return invoke<NativeCommands[K]["result"]>(command, args);
}

export interface SafeGateway {
  readonly native: boolean;
  loadState<T>(): Promise<T | undefined>;
  saveState<T>(state: T): Promise<void>;
}

export function createGateway(storage?: Storage): SafeGateway {
  let browserStorage = storage;
  if (!browserStorage && typeof window !== "undefined") {
    try { browserStorage = window.localStorage; } catch { browserStorage = undefined; }
  }
  const key = "language-learning-lite:state:v1";
  return {
    get native() { return isNativeRuntime(); },
    async loadState<T>() {
      if (isNativeRuntime()) return (await nativeInvoke("load_state", {})) as T | null ?? undefined;
      try {
        const serialized = browserStorage?.getItem(key);
        return serialized ? JSON.parse(serialized) as T : undefined;
      } catch (error) {
        throw new Error(`Could not read browser progress: ${String(error)}`);
      }
    },
    async saveState<T>(state: T) {
      if (isNativeRuntime()) {
        await nativeInvoke("save_state", { state });
        return;
      }
      try { browserStorage?.setItem(key, JSON.stringify(state)); }
      catch (error) { throw new Error(`Could not save browser progress: ${String(error)}`); }
    },
  };
}
