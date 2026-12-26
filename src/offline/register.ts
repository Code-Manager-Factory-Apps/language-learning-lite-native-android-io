/** Call once from the browser app entry point. Native Tauri windows use the packaged webview. */
export async function registerOfflineShell(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || window.location.protocol !== "https:" && window.location.hostname !== "localhost") return undefined;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  } catch (error) {
    console.warn("Offline shell registration failed", error);
    return undefined;
  }
}
