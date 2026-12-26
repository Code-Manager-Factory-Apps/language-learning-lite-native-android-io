import type { Attempt, PeerDevice, PhrasePack, StorageAdapter, StorageBundle } from "../core/contracts";

export interface ShareGrant {
  id: string;
  peerId: string;
  packIds: string[];
  progress: boolean;
  updatedAt: string;
  revoked?: boolean;
}

export interface PeerSnapshot {
  id: string;
  peerId: string;
  receivedAt: string;
  attempts: Attempt[];
}

const MAX_PACKS = 100;
const MAX_PHRASES = 500;
const MAX_TEXT = 2_000;
const ID = /^[\w:.-]{1,128}$/u;

function safeText(value: unknown, max = MAX_TEXT): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function validPack(value: unknown): value is PhrasePack {
  if (!value || typeof value !== "object") return false;
  const pack = value as Partial<PhrasePack>;
  return safeText(pack.id, 128) && ID.test(pack.id) && safeText(pack.name, 120) &&
    ["es-ES", "fr-FR", "de-DE"].includes(String(pack.locale)) && Number.isSafeInteger(pack.revision) &&
    Array.isArray(pack.phrases) && pack.phrases.length <= MAX_PHRASES && safeText(pack.updatedAt, 64) &&
    pack.phrases.every((phrase) => phrase && ID.test(phrase.id) && phrase.locale === pack.locale &&
      safeText(phrase.text, 500) && safeText(phrase.meaning, 500) &&
      (phrase.guide === undefined || safeText(phrase.guide, 500)) &&
      (phrase.revision === undefined || Number.isSafeInteger(phrase.revision)));
}

function validAttempt(value: unknown): value is Attempt {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Attempt>;
  if (!safeText(item.id, 128) || !ID.test(item.id) || !safeText(item.phraseId, 128) || !ID.test(item.phraseId) ||
      !Number.isSafeInteger(item.phraseRevision) || !safeText(item.timestamp, 64) || !safeText(item.localDay, 16)) return false;
  if (item.feedbackMode === "self-check") return !!item.result && "confirmed" in item.result && typeof item.result.confirmed === "boolean";
  if (item.feedbackMode !== "word-match" || !item.result || !("targetWords" in item.result)) return false;
  return Number.isSafeInteger(item.result.matchedWords) && Number.isSafeInteger(item.result.targetWords) &&
    item.result.targetWords > 0 && item.result.matchedWords >= 0 && item.result.matchedWords <= item.result.targetWords &&
    item.result.percent === Math.round(item.result.matchedWords / item.result.targetWords * 100);
}

function cleanBundle(bundle: StorageBundle): StorageBundle {
  if (!bundle || bundle.schemaVersion !== 1 || !Array.isArray(bundle.packs) || bundle.packs.length > MAX_PACKS ||
      !Array.isArray(bundle.attempts) || bundle.attempts.length > 100_000) throw new Error("This share has an unsupported or oversized format.");
  if (!bundle.packs.every(validPack) || !bundle.attempts.every(validAttempt)) throw new Error("This share contains invalid records and was rejected.");
  const packsById = new Map<string, PhrasePack>();
  for (const pack of bundle.packs) {
    const previous = packsById.get(pack.id);
    if (!previous || pack.revision > previous.revision ||
        (pack.revision === previous.revision && JSON.stringify(pack) > JSON.stringify(previous))) packsById.set(pack.id, pack);
  }
  const attemptsById = new Map<string, Attempt>();
  for (const attempt of bundle.attempts) {
    const previous = attemptsById.get(attempt.id);
    if (!previous || attempt.timestamp > previous.timestamp) attemptsById.set(attempt.id, attempt);
  }
  return { schemaVersion: 1, preferences: {}, packs: [...packsById.values()], attempts: [...attemptsById.values()], grants: [], peerMetadata: [] };
}

export class SharingStorageAdapter implements StorageAdapter {
  constructor(private readonly base: StorageAdapter, private readonly deviceId: string) {}
  list<T>(collection: string): Promise<T[]> { return this.base.list<T>(collection); }
  get<T>(collection: string, id: string): Promise<T | undefined> { return this.base.get<T>(collection, id); }
  upsert<T extends { id: string }>(collection: string, value: T): Promise<void> { return this.base.upsert(collection, value); }
  remove(collection: string, id: string): Promise<void> { return this.base.remove(collection, id); }
  subscribe<T>(collection: string, listener: (values: T[]) => void): () => void { return this.base.subscribe(collection, listener); }
  exportBundle(): Promise<StorageBundle> { return this.base.exportBundle(); }
  importBundle(bundle: StorageBundle, mode: "merge" | "replace"): Promise<void> { return this.base.importBundle(bundle, mode); }

  async grant(peer: PeerDevice, packIds: string[], progress: boolean): Promise<ShareGrant> {
    const known = new Set((await this.base.list<PhrasePack>("packs")).map((pack) => pack.id));
    const selected = [...new Set(packIds)].filter((id) => known.has(id));
    const grant: ShareGrant = { id: `grant:${peer.id}`, peerId: peer.id, packIds: selected, progress, updatedAt: new Date().toISOString() };
    await this.base.upsert("grants", grant);
    return grant;
  }

  async bundleFor(peerId: string): Promise<StorageBundle> {
    const grant = await this.base.get<ShareGrant>("grants", `grant:${peerId}`);
    if (!grant || grant.revoked) return { schemaVersion: 1, preferences: {}, packs: [], attempts: [], grants: [], peerMetadata: [] };
    const packs = (await this.base.list<PhrasePack>("packs")).filter((pack) => grant.packIds.includes(pack.id));
    const attempts = grant.progress ? await this.base.list<Attempt>("attempts") : [];
    return { schemaVersion: 1, preferences: {}, packs, attempts, grants: [], peerMetadata: [] };
  }

  async preview(bundle: StorageBundle): Promise<StorageBundle> { return cleanBundle(bundle); }

  async accept(peer: PeerDevice, raw: StorageBundle): Promise<{ packs: number; attempts: number }> {
    const incoming = cleanBundle(raw);
    const existing = new Map((await this.base.list<PhrasePack>("packs")).map((pack) => [pack.id, pack]));
    for (const pack of incoming.packs) {
      const current = existing.get(pack.id);
      if (!current || pack.revision > current.revision ||
          (pack.revision === current.revision && peer.id.localeCompare(this.deviceId) > 0)) {
        await this.base.upsert("packs", pack);
      }
    }
    const snapshots = await this.base.get<PeerSnapshot>("peerSnapshots", `snapshot:${peer.id}`);
    const merged = new Map((snapshots?.attempts ?? []).map((attempt) => [attempt.id, attempt]));
    for (const attempt of incoming.attempts) merged.set(attempt.id, attempt);
    const attempts = [...merged.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    await this.base.upsert("peerSnapshots", { id: `snapshot:${peer.id}`, peerId: peer.id, receivedAt: new Date().toISOString(), attempts });
    return { packs: incoming.packs.length, attempts: incoming.attempts.length };
  }
}

export function createSharingStorage(base: StorageAdapter, deviceId: string): SharingStorageAdapter {
  return new SharingStorageAdapter(base, deviceId);
}
