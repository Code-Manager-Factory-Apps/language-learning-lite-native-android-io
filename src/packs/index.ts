import type { Locale, Phrase, PhrasePack, ScreenContext, ScreenModule } from "../core/contracts";

const MAX_NAME = 80;
const MAX_PHRASE = 500;
const MAX_MEANING = 500;
const MAX_GUIDE = 240;
const MAX_ENTRIES = 500;
const ACTIVE_PACK_KEY = "activePack";
const LOCALES: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: "es-ES", label: "Spanish" }, { id: "fr-FR", label: "French" }, { id: "de-DE", label: "German" },
];

export interface PackEntryDraft { id?: string; text: string; meaning: string; guide?: string; }
export interface PackDraft { name: string; locale: Locale; phrases: PackEntryDraft[]; }

export function splitPack(pack: PhrasePack, size = 8): PhrasePack[] {
  const chunkSize = Math.max(5, Math.min(8, Math.floor(size) || 8));
  const chunks: PhrasePack[] = [];
  for (let offset = 0; offset < pack.phrases.length; offset += chunkSize) {
    chunks.push({ ...pack, id: `${pack.id}:part:${Math.floor(offset / chunkSize) + 1}`, name: pack.phrases.length > chunkSize ? `${pack.name} · ${Math.floor(offset / chunkSize) + 1}` : pack.name, phrases: pack.phrases.slice(offset, offset + chunkSize) });
  }
  return chunks;
}

export async function getActivePack(storage: ScreenContext["storage"]): Promise<PhrasePack | undefined> {
  const active = await storage.get<{ id: string; packId?: string }>("preferences", ACTIVE_PACK_KEY);
  return active?.packId ? storage.get<PhrasePack>("packs", active.packId) : undefined;
}

export function validatePackDraft(draft: PackDraft): string[] {
  const issues: string[] = [];
  if (!draft.name.trim()) issues.push("Add a pack name.");
  if (draft.name.trim().length > MAX_NAME) issues.push(`Pack names can be up to ${MAX_NAME} characters.`);
  if (!LOCALES.some((locale) => locale.id === draft.locale)) issues.push("Choose Spanish, French or German.");
  if (!draft.phrases.length) issues.push("Add at least one phrase and meaning pair.");
  if (draft.phrases.length > MAX_ENTRIES) issues.push(`A pack can contain up to ${MAX_ENTRIES} entries.`);
  draft.phrases.forEach((entry, index) => {
    const number = index + 1;
    if (!entry.text.trim()) issues.push(`Entry ${number}: add a phrase.`);
    if (!entry.meaning.trim()) issues.push(`Entry ${number}: add a meaning.`);
    if (entry.text.trim().length > MAX_PHRASE) issues.push(`Entry ${number}: phrase is over ${MAX_PHRASE} characters.`);
    if (entry.meaning.trim().length > MAX_MEANING) issues.push(`Entry ${number}: meaning is over ${MAX_MEANING} characters.`);
    if ((entry.guide ?? "").trim().length > MAX_GUIDE) issues.push(`Entry ${number}: guide is over ${MAX_GUIDE} characters.`);
  });
  return issues;
}

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `pack-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ""): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag); if (className) item.className = className; return item;
}
function action(label: string, handler: () => void, secondary = false): HTMLButtonElement {
  const button = el("button", secondary ? "pack-secondary" : ""); button.type = "button"; button.textContent = label; button.addEventListener("click", handler); return button;
}
function field(label: string, value: string, maxLength: number, multiline = false): { wrap: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement } {
  const wrap = el("label", "pack-field"); const caption = el("span"); caption.textContent = label;
  const input = multiline ? el("textarea") : el("input"); input.value = value; input.maxLength = maxLength; input.setAttribute("aria-label", label);
  wrap.append(caption, input); return { wrap, input };
}

export function mountPacks(context: ScreenContext): () => void {
  const { root, storage, navigation, speech } = context;
  const style = el("style");
  style.textContent = `.pack-library{color:#20352f}.pack-row,.pack-entry{border:1px solid #e4e9e3;border-radius:16px;padding:1rem;margin:.75rem 0;background:#fbfcfa}.pack-row h2{font-size:1.15rem;margin:0}.pack-row-head,.pack-actions{display:flex;align-items:center;justify-content:space-between;gap:.55rem;flex-wrap:wrap}.pack-actions{justify-content:flex-start;margin-top:.85rem}.pack-secondary{background:#edf1ed;color:#243b35}.pack-field{display:grid;gap:.3rem;font-weight:650;margin:.65rem 0}.pack-field input,.pack-field textarea,.pack-select{font:inherit;color:inherit;border:1px solid #b9c9c0;border-radius:10px;padding:.7rem;background:white;width:100%}.pack-field textarea{min-height:75px;resize:vertical}.pack-editor{background:#f5f8f4;border-radius:16px;padding:1rem;margin:1rem 0}.pack-error{color:#8e3029}.pack-note{color:#5d6965;font-size:.92rem}.pack-entry-title{display:flex;justify-content:space-between;align-items:center}.pack-empty{border:1px dashed #b9c9c0;padding:1.2rem;border-radius:16px}`;
  const panel = el("section", "pack-library");
  root.append(style, panel);
  let packs: PhrasePack[] = [];
  let editingId: string | undefined;
  let working = false;
  let message = "";
  let disposed = false;
  const unsubscribe = storage.subscribe<PhrasePack>("packs", (values) => { packs = values; render(); });

  function entryDraft(phrase?: Phrase): PackEntryDraft { return phrase ? { id: phrase.id, text: phrase.text, meaning: phrase.meaning, guide: phrase.guide ?? "" } : { text: "", meaning: "", guide: "" }; }
  function renderEditor(pack?: PhrasePack) {
    const form = el("form", "pack-editor");
    const title = el("h2"); title.textContent = pack ? "Edit pack" : "Create a pack";
    const name = field("Pack name", pack?.name ?? "", MAX_NAME);
    const localeLabel = el("label", "pack-field"); const localeCaption = el("span"); localeCaption.textContent = "Language";
    const locale = el("select", "pack-select"); locale.setAttribute("aria-label", "Language");
    LOCALES.forEach(({ id, label }) => { const option = el("option"); option.value = id; option.textContent = label; locale.append(option); }); locale.value = pack?.locale ?? "es-ES";
    const entries = el("div"); const draftEntries = (pack?.phrases ?? []).map(entryDraft); if (!draftEntries.length) draftEntries.push(entryDraft());
    function renderEntries() {
      entries.replaceChildren();
      draftEntries.forEach((entry, index) => {
        const card = el("div", "pack-entry"); const head = el("div", "pack-entry-title"); const heading = el("strong"); heading.textContent = `Phrase ${index + 1}`; head.append(heading);
        if (draftEntries.length > 1) head.append(action("Remove", () => { draftEntries.splice(index, 1); renderEntries(); }, true));
        const phrase = field("Phrase", entry.text, MAX_PHRASE, true); const meaning = field("Meaning", entry.meaning, MAX_MEANING, true); const guide = field("Pronunciation guide (optional)", entry.guide ?? "", MAX_GUIDE);
        phrase.input.addEventListener("input", () => { entry.text = phrase.input.value; }); meaning.input.addEventListener("input", () => { entry.meaning = meaning.input.value; }); guide.input.addEventListener("input", () => { entry.guide = guide.input.value; });
        card.append(head, phrase.wrap, meaning.wrap, guide.wrap); entries.append(card);
      });
    }
    renderEntries();
    const errors = el("ul", "pack-error"); errors.setAttribute("aria-live", "polite");
    const controls = el("div", "pack-actions");
    controls.append(action("Add phrase", () => { if (draftEntries.length >= MAX_ENTRIES) { message = `A pack can contain up to ${MAX_ENTRIES} entries.`; render(); return; } draftEntries.push(entryDraft()); renderEntries(); }, true));
    const save = action(working ? "Saving…" : "Save pack", () => {}); save.type = "submit";
    controls.append(save, action("Cancel", () => { editingId = undefined; message = ""; render(); }, true));
    localeLabel.append(localeCaption, locale); form.append(title, name.wrap, localeLabel, entries, errors, controls);
    form.addEventListener("submit", (event) => {
      event.preventDefault(); if (working) return;
      const draft: PackDraft = { name: name.input.value, locale: locale.value as Locale, phrases: draftEntries };
      const problems = validatePackDraft(draft);
      if (problems.length) { errors.replaceChildren(...problems.map((problem) => { const li = el("li"); li.textContent = problem; return li; })); return; }
      void saveDraft(pack, draft);
    });
    return form;
  }
  async function saveDraft(existing: PhrasePack | undefined, draft: PackDraft) {
    working = true; message = ""; render();
    try {
      const revision = (existing?.revision ?? 0) + 1;
      const previous = new Map((existing?.phrases ?? []).map((phrase) => [phrase.id, phrase]));
      const phrases: Phrase[] = draft.phrases.map((entry) => {
        const old = entry.id ? previous.get(entry.id) : undefined;
        return { id: entry.id ?? `${existing?.id ?? "custom"}:${makeId()}`, locale: draft.locale, text: entry.text.trim(), meaning: entry.meaning.trim(), ...(entry.guide?.trim() ? { guide: entry.guide.trim() } : {}), revision: old ? (old.revision ?? 1) + 1 : 1 };
      });
      const pack: PhrasePack = { id: existing?.id ?? makeId(), name: draft.name.trim(), locale: draft.locale, phrases, revision, updatedAt: new Date().toISOString() };
      await storage.upsert("packs", pack); editingId = undefined; message = "Pack saved on this device.";
    } catch (error) { message = `Could not save this pack: ${error instanceof Error ? error.message : String(error)}`; }
    finally { working = false; render(); }
  }
  async function removePack(pack: PhrasePack) {
    if (working) return;
    working = true; message = ""; render();
    try {
      const ids = new Set(pack.phrases.map((phrase) => phrase.id));
      for (const attempt of await storage.list<{ id: string; phraseId: string }>("attempts")) if (ids.has(attempt.phraseId)) await storage.remove("attempts", attempt.id);
      await storage.remove("packs", pack.id);
      const active = await storage.get<{ id: string; packId?: string }>("preferences", ACTIVE_PACK_KEY);
      if (active?.packId === pack.id) await storage.remove("preferences", ACTIVE_PACK_KEY);
      message = "Pack removed. Its phrases were also removed from review.";
    } catch (error) { message = `Could not remove this pack: ${error instanceof Error ? error.message : String(error)}`; }
    finally { working = false; render(); }
  }
  async function practice(pack: PhrasePack, route: "lesson" | "dialogue" | "review" | "sharing") {
    try {
      await storage.upsert("preferences", { id: ACTIVE_PACK_KEY, packId: pack.id, selectedAt: new Date().toISOString() });
      if (route === "lesson") {
        const capability = await speech.capability(pack.locale);
        if (capability.playback === "unavailable") message = "Text practice is ready. Enable an installed device voice to hear custom phrases.";
      }
      navigation.go(route);
    } catch (error) { message = `Could not open this pack: ${error instanceof Error ? error.message : String(error)}`; render(); }
  }
  function render() {
    if (disposed) return;
    panel.replaceChildren(); const title = el("h1"); title.textContent = "Your phrase packs";
    const intro = el("p", "pack-note"); intro.textContent = "Create a phrase and meaning pair, then use the same lesson, dialogue, review and sharing routes as other phrases.";
    const create = action("Create pack", () => { editingId = "new"; message = ""; render(); });
    panel.append(title, intro, create);
    if (message) { const status = el("p", "pack-note"); status.setAttribute("role", "status"); status.textContent = message; panel.append(status); }
    if (editingId) panel.append(renderEditor(editingId === "new" ? undefined : packs.find((pack) => pack.id === editingId)));
    if (!packs.length) { const empty = el("p", "pack-empty"); empty.textContent = "No custom packs yet. A single phrase is enough to get started."; panel.append(empty); }
    packs.forEach((pack) => {
      const card = el("article", "pack-row"); const head = el("div", "pack-row-head"); const name = el("h2"); name.textContent = pack.name; const info = el("span", "pack-note"); info.textContent = `${LOCALES.find((locale) => locale.id === pack.locale)?.label ?? pack.locale} · ${pack.phrases.length} ${pack.phrases.length === 1 ? "phrase" : "phrases"}`; head.append(name, info);
      const preview = el("p", "pack-note"); preview.textContent = pack.phrases.slice(0, 3).map((phrase) => `${phrase.text} — ${phrase.meaning}`).join(" · ");
      const buttons = el("div", "pack-actions"); buttons.append(action("Practice", () => void practice(pack, "lesson")), action("Dialogue", () => void practice(pack, "dialogue"), true), action("Review", () => void practice(pack, "review"), true), action("Share", () => void practice(pack, "sharing"), true), action("Edit", () => { editingId = pack.id; message = ""; render(); }, true), action("Duplicate", () => { void storage.upsert("packs", { ...pack, id: makeId(), name: `${pack.name} copy`, revision: 1, updatedAt: new Date().toISOString(), phrases: pack.phrases.map((phrase) => ({ ...phrase, id: `${makeId()}`, revision: 1 })) }).then(() => { message = "Pack duplicated."; render(); }).catch((error: unknown) => { message = `Could not duplicate this pack: ${String(error)}`; render(); }); }, true), action("Delete", () => void removePack(pack), true));
      card.append(head, preview, buttons); panel.append(card);
    });
  }
  render();
  return () => { disposed = true; unsubscribe(); style.remove(); panel.remove(); };
}

export const packsScreen: ScreenModule = { mount: mountPacks };
