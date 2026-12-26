export type Locale = "es-ES" | "fr-FR" | "de-DE";
export type ScenarioId = "greetings" | "cafe" | "directions" | "transport" | "shopping" | "emergencies";
export type RouteId = "home" | "lesson" | "dialogue" | "progress" | "review" | "packs" | "sharing";
export type FeedbackMode = "word-match" | "self-check";

export interface Phrase {
  id: string;
  locale: Locale;
  text: string;
  meaning: string;
  guide?: string;
  revision?: number;
}

export interface DialogueTurn {
  partnerLine: string;
  meaning: string;
  hint: string;
  allowedReplyIds: string[];
}

export interface Lesson {
  id: string;
  locale: Locale;
  scenario: ScenarioId;
  phraseIds: string[];
  turns: DialogueTurn[];
}

export interface PhrasePack {
  id: string;
  name: string;
  locale: Locale;
  phrases: Phrase[];
  revision: number;
  updatedAt: string;
}

export interface Attempt {
  id: string;
  phraseId: string;
  phraseRevision: number;
  timestamp: string;
  localDay: string;
  feedbackMode: FeedbackMode;
  result: { matchedWords: number; targetWords: number; percent: number } | { confirmed: boolean };
}

export interface StorageBundle {
  schemaVersion: number;
  preferences: Record<string, unknown>;
  packs: PhrasePack[];
  attempts: Attempt[];
  grants: Array<Record<string, unknown>>;
  peerMetadata: Array<Record<string, unknown>>;
}

export type ImportMode = "merge" | "replace";
export interface StorageAdapter {
  list<T>(collection: string): Promise<T[]>;
  get<T>(collection: string, id: string): Promise<T | undefined>;
  upsert<T extends { id: string }>(collection: string, value: T): Promise<void>;
  remove(collection: string, id: string): Promise<void>;
  subscribe<T>(collection: string, listener: (values: T[]) => void): () => void;
  exportBundle(): Promise<StorageBundle>;
  importBundle(bundle: StorageBundle, mode: ImportMode): Promise<void>;
}

export interface CatalogPort {
  languages(): ReadonlyArray<{ locale: Locale; name: string }>;
  scenarios(locale: Locale): ReadonlyArray<{ id: ScenarioId; name: string }>;
  resolveRequest(input: string): { locale: Locale; scenario: ScenarioId } | { clarification: string };
  getLesson(locale: Locale, scenario: ScenarioId): Lesson;
  getPhrase(id: string): Phrase | undefined;
  getPhrases(ids: readonly string[]): Phrase[];
}

export interface SpeechCapability {
  locale: Locale;
  playback: "device" | "packaged" | "unavailable";
  recognition: "local" | "unavailable";
}
export interface SpeechPort {
  capability(locale: Locale): Promise<SpeechCapability>;
  speak(text: string, locale: Locale): Promise<void>;
  startCapture(): Promise<void>;
  stopCapture(): Promise<Blob | undefined>;
  replayTake(): Promise<void>;
  transcribeLocally(locale: Locale): Promise<string | undefined>;
  dispose(): Promise<void>;
}

export interface PeerDevice { id: string; label: string; fingerprint: string; pairedAt: string; }
export interface PeerPort {
  invite(): Promise<{ code: string; expiresAt: string }>;
  join(invite: string): Promise<PeerDevice>;
  verify(deviceId: string, fingerprint: string): Promise<boolean>;
  send(deviceId: string, bundle: StorageBundle): Promise<void>;
  receive(deviceId: string): Promise<StorageBundle | undefined>;
  disconnect(deviceId: string): Promise<void>;
  revoke(deviceId: string): Promise<void>;
  listPaired(): Promise<PeerDevice[]>;
}

export interface ClockPort { now(): Date; localDay(date?: Date): string; }
export interface NavigationPort {
  current(): RouteId;
  go(route: RouteId): void;
  subscribe(listener: (route: RouteId) => void): () => void;
}

export interface AppServices {
  catalog: CatalogPort;
  speech: SpeechPort;
  storage: StorageAdapter;
  peers: PeerPort;
  clock: ClockPort;
  navigation: NavigationPort;
}
export interface ScreenContext extends AppServices {
  root: HTMLElement;
  route: RouteId;
}
export interface ScreenModule { mount(context: ScreenContext): () => void; }

export interface NativeCommands {
  load_state: { args: Record<string, never>; result: unknown | null };
  save_state: { args: { state: unknown }; result: void };
}
