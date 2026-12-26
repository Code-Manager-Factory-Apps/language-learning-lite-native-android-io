import { createGateway } from "./core/gateway";
import { createNavigation, mountRouter, ROUTES } from "./core/router";
import type { AppServices, CatalogPort, Locale, PhrasePack, RouteId, ScenarioId, ScreenModule, StorageAdapter, StorageBundle, SpeechPort } from "./core/contracts";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("App root is missing.");

const style = document.createElement("style");
style.textContent = `
:root{font:16px/1.5 system-ui,sans-serif;color:#202b2a;background:#f6f5f0;font-synthesis:none}*{box-sizing:border-box}body{margin:0}button{font:inherit;min-height:48px;border:0;border-radius:14px;padding:.7rem 1rem;background:#176e61;color:white;cursor:pointer}button:focus-visible{outline:3px solid #d99345;outline-offset:2px}.shell{min-height:100dvh;max-width:980px;margin:auto;padding:clamp(1rem,4vw,2.5rem);padding-bottom:2rem}.top{display:flex;align-items:center;justify-content:space-between;gap:1rem}.brand{font-weight:750;font-size:1.15rem}.layout{display:grid;grid-template-columns: minmax(150px,220px) 1fr;gap:2rem;margin-top:2rem}.nav{display:grid;align-content:start;gap:.45rem}.nav button{background:transparent;color:inherit;text-align:left}.nav button[aria-current=page]{background:#e2eee8;color:#155d51;font-weight:700}.content{background:#fff;border:1px solid #e6e5df;border-radius:24px;padding:clamp(1.2rem,4vw,2.2rem);min-height:380px}h1{font-size:clamp(1.8rem,5vw,2.6rem);line-height:1.12;margin:.25rem 0 1rem}.eyebrow{font-size:.76rem;letter-spacing:.11em;font-weight:700;color:#53716a;text-transform:uppercase}.muted{color:#5d6965}.route-list{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1.5rem}.route-list button{background:#edf1ed;color:#243b35}.footer{color:#5d6965;margin-top:1rem;font-size:.88rem}@media(max-width:680px){.layout{display:flex;flex-direction:column;gap:1rem;margin-top:1rem}.nav{display:flex;overflow:auto;gap:.25rem;padding-bottom:.25rem}.nav button{white-space:nowrap;min-height:44px}.content{min-height:55vh;border-radius:20px}.top{align-items:flex-start}}
`;
document.head.append(style);

const gateway = createGateway();
type State = { [collection: string]: Record<string, unknown>[] };
const subscriptions = new Map<string, Set<(values: unknown[]) => void>>();
const storage: StorageAdapter = {
  async list<T>(collection: string) { const state = await gateway.loadState<State>() ?? {}; return (state[collection] ?? []) as T[]; },
  async get<T>(collection: string, id: string) { return (await this.list<T & { id: string }>(collection)).find((item) => item.id === id); },
  async upsert<T extends { id: string }>(collection: string, value: T) {
    const state = await gateway.loadState<State>() ?? {};
    const records = state[collection] ?? [];
    const index = records.findIndex((entry) => entry.id === value.id);
    if (index < 0) records.push(value); else records[index] = value;
    state[collection] = records; await gateway.saveState(state);
    subscriptions.get(collection)?.forEach((fn) => fn(records));
  },
  async remove(collection: string, id: string) {
    const state = await gateway.loadState<State>() ?? {};
    state[collection] = (state[collection] ?? []).filter((entry) => entry.id !== id);
    await gateway.saveState(state); subscriptions.get(collection)?.forEach((fn) => fn(state[collection]));
  },
  subscribe<T>(collection: string, listener: (values: T[]) => void) {
    const listeners = subscriptions.get(collection) ?? new Set(); subscriptions.set(collection, listeners);
    const callback = listener as (values: unknown[]) => void; listeners.add(callback);
    void this.list<T>(collection).then(callback);
    return () => { listeners.delete(callback); if (!listeners.size) subscriptions.delete(collection); };
  },
  async exportBundle() {
    const [preferences, packs, attempts, grants, peerMetadata] = await Promise.all(["preferences", "packs", "attempts", "grants", "peerMetadata"].map((key) => this.list<Record<string, unknown>>(key)));
    return { schemaVersion: 1, preferences: Object.fromEntries(preferences.map((item) => [String(item.id), item])), packs: packs as unknown as PhrasePack[], attempts: attempts as unknown as StorageBundle["attempts"], grants, peerMetadata };
  },
  async importBundle(bundle: StorageBundle, mode: "merge" | "replace") {
    const keys = ["preferences", "packs", "attempts", "grants", "peerMetadata"];
    for (const key of keys) {
      const entries: Record<string, unknown>[] = key === "preferences" ? Object.entries(bundle.preferences).map(([id, value]) => Object.assign({ id }, value)) : bundle[key as keyof StorageBundle] as unknown as Record<string, unknown>[];
      if (mode === "replace") {
        const existing = await this.list<{ id: string }>(key);
        for (const value of existing) await this.remove(key, value.id);
      }
      for (const value of entries) if (value && typeof value === "object" && "id" in value) await this.upsert(key, value as { id: string });
    }
  },
};

const locales: Array<{ locale: Locale; name: string }> = [{ locale: "es-ES", name: "Spanish" }, { locale: "fr-FR", name: "French" }, { locale: "de-DE", name: "German" }];
const scenarioNames: Record<ScenarioId, string> = { greetings: "Greetings", cafe: "Café", directions: "Directions", transport: "Transport", shopping: "Shopping", emergencies: "Emergencies" };
const catalog: CatalogPort = {
  languages: () => locales,
  scenarios: () => Object.entries(scenarioNames).map(([id, name]) => ({ id: id as ScenarioId, name })),
  resolveRequest(input) {
    const value = input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const language = locales.find(({ name }) => value.includes(name.toLowerCase()));
    const scenario = value.includes("coffee") || value.includes("cafe") || value.includes("order") ? "cafe" : Object.entries(scenarioNames).find(([id, name]) => value.includes(id) || value.includes(name.toLowerCase()))?.[0] as ScenarioId | undefined;
    return language && scenario ? { locale: language.locale, scenario } : { clarification: "Choose a language and a travel situation to make a lesson." };
  },
  getLesson(locale, scenario) { return { id: `${locale}:${scenario}`, locale, scenario, phraseIds: [], turns: [] }; },
  getPhrase: () => undefined,
  getPhrases: () => [],
};
const speech: SpeechPort = {
  async capability(locale) { return { locale, playback: typeof window !== "undefined" && "speechSynthesis" in window ? "device" : "unavailable", recognition: "unavailable" }; },
  async speak(text, locale) {
    if (!("speechSynthesis" in window)) throw new Error("Speech playback is unavailable on this device.");
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text); utterance.lang = locale;
    window.speechSynthesis.speak(utterance);
  },
  async startCapture() { throw new Error("Recording is not configured in this shell."); },
  async stopCapture() { return undefined; },
  async replayTake() { throw new Error("There is no recording to replay."); },
  async transcribeLocally() { return undefined; },
  async dispose() { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); },
};
const unsupportedPeers: AppServices["peers"] = {
  async invite() { throw new Error("Peer sharing is not available yet."); }, async join() { throw new Error("Peer sharing is not available yet."); },
  async verify() { return false; }, async send() { throw new Error("Peer sharing is not available yet."); },
  async receive() { return undefined; }, async disconnect() {}, async revoke() {}, async listPaired() { return []; },
};
const navigation = createNavigation();
const services: AppServices = { catalog, speech, storage, peers: unsupportedPeers, clock: { now: () => new Date(), localDay: (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` }, navigation };

function screen(title: string, description: string): ScreenModule {
  return { mount({ root, route }) {
    const shell = document.createElement("div"); shell.className = "shell";
    const header = document.createElement("header"); header.className = "top";
    const brand = document.createElement("span"); brand.className = "brand"; brand.textContent = "Little Phrasebook";
    const status = document.createElement("span"); status.className = "muted"; status.textContent = gateway.native ? "On this device" : "Browser mode · saved in this browser";
    header.append(brand, status);
    const layout = document.createElement("div"); layout.className = "layout";
    const nav = document.createElement("nav"); nav.className = "nav"; nav.setAttribute("aria-label", "Main navigation");
    for (const item of ROUTES) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = item.label;
      if (item.id === route) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => navigation.go(item.id)); nav.append(button);
    }
    const content = document.createElement("section"); content.className = "content";
    const eyebrow = document.createElement("p"); eyebrow.className = "eyebrow"; eyebrow.textContent = "A small moment, a new phrase";
    const heading = document.createElement("h1"); heading.textContent = title;
    const body = document.createElement("p"); body.className = "muted"; body.textContent = description;
    const links = document.createElement("div"); links.className = "route-list";
    for (const item of ROUTES) { const button = document.createElement("button"); button.type = "button"; button.textContent = item.label; button.addEventListener("click", () => navigation.go(item.id)); links.append(button); }
    content.append(eyebrow, heading, body, links); layout.append(nav, content);
    const footer = document.createElement("footer"); footer.className = "footer"; footer.textContent = "Offline by design · your progress stays on this device";
    shell.append(header, layout, footer); root.append(shell);
    return () => shell.remove();
  } };
}
const screens: Record<RouteId, ScreenModule> = {
  home: screen("Feel ready to say hello.", "Choose a language and a travel situation, then practice a few useful phrases at your own pace."),
  lesson: screen("Your mini lesson", "A short set of phrases with meaning, pronunciation guidance and device speech."),
  dialogue: screen("Try a quick conversation", "Practice a few exchanges with hints from your current lesson."),
  progress: screen("Your progress", "Keep track of phrases you have practiced and return for another small session."),
  review: screen("A little review", "Bring practiced phrases back for another look."),
  packs: screen("Your phrase packs", "Keep useful custom phrases together for practice."),
  sharing: screen("Share with a friend", "Pair directly with another nearby device to share selected phrase packs."),
};
mountRouter(root, services, screens);
