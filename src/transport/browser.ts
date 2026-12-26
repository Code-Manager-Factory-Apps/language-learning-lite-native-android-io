import type { PeerDevice, StorageBundle } from "../core/contracts";

const VERSION = 1;
const MAX_SIGNAL_BYTES = 192_000;
const MAX_BUNDLE_BYTES = 2_000_000;
const INVITE_TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const DB_NAME = "language-learning-lite-peer-v1";

type Signal = { v: 1; kind: "offer" | "answer"; id: string; created: number; expires: number; sdp: string; identity: JsonWebKey };
type Identity = { publicKey: CryptoKey; privateKey: CryptoKey; jwk: JsonWebKey; id: string; fingerprint: string };
type AuthMessage = { type: "auth"; challenge: string; identity: JsonWebKey; signature: string };

function encode(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function decode<T>(input: string): T {
  if (input.length > MAX_SIGNAL_BYTES * 2) throw new Error("Invitation is too large.");
  try {
    const raw = atob(input.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    if (bytes.byteLength > MAX_SIGNAL_BYTES) throw new Error("Invitation is too large.");
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as T;
  } catch { throw new Error("Invitation text is invalid or damaged."); }
}
function canonicalJwk(jwk: JsonWebKey): string {
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || jwk.d) throw new Error("Unsupported device identity key.");
  return JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
}
async function digest(text: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...hash].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function identity(): Promise<Identity> {
  const db = await openDb();
  const existing = await request<Identity | undefined>(db.transaction("identity", "readonly").objectStore("identity").get("device"));
  if (existing) return existing;
  const generated = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const privateJwk = await crypto.subtle.exportKey("jwk", generated.privateKey);
  const jwk = await crypto.subtle.exportKey("jwk", generated.publicKey);
  const id = await digest(canonicalJwk(jwk));
  const privateKey = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const created = { publicKey: generated.publicKey, privateKey, jwk, id, fingerprint: id.match(/.{1,4}/g)?.join(" ") ?? id };
  await request(db.transaction("identity", "readwrite").objectStore("identity").put(created, "device"));
  return created;
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB_NAME, 1);
    opening.onupgradeneeded = () => { const db = opening.result; db.createObjectStore("identity"); db.createObjectStore("revoked"); db.createObjectStore("paired"); };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(new Error("Secure browser identity storage is unavailable."));
  });
}
function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error); });
}
async function alreadyUsed(id: string): Promise<boolean> {
  const db = await openDb();
  const state = await request<{ count: number; used: boolean } | undefined>(db.transaction("revoked", "readonly").objectStore("revoked").get(id));
  return !!state?.used || (state?.count ?? 0) >= MAX_ATTEMPTS;
}
async function recordAttempt(id: string, accepted = false): Promise<void> {
  const db = await openDb(); const store = db.transaction("revoked", "readwrite").objectStore("revoked");
  const previous = await request<{ count: number; used: boolean } | undefined>(store.get(id));
  await request(store.put({ count: (previous?.count ?? 0) + 1, used: accepted || !!previous?.used }, id));
}
async function verifySignal(value: string, kind: Signal["kind"]): Promise<Signal> {
  const signal = decode<Signal>(value);
  if (!signal || signal.v !== VERSION || signal.kind !== kind || typeof signal.id !== "string" || typeof signal.sdp !== "string" || signal.sdp.length > MAX_SIGNAL_BYTES) throw new Error("This invitation has the wrong format.");
  if (!Number.isFinite(signal.created) || !Number.isFinite(signal.expires) || signal.expires < Date.now() || signal.created > Date.now() + 30_000 || signal.expires - signal.created > INVITE_TTL_MS) throw new Error("This invitation has expired or has an invalid time window.");
  if (await alreadyUsed(signal.id)) throw new Error("Too many attempts for this invitation. Create a new invitation.");
  return signal;
}

/** Manual WebRTC pairing. Exchange the full strings by QR or copy; no signaling or ICE service is contacted. */
export class BrowserPairing {
  private pc?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private channelReady?: Promise<RTCDataChannel>;
  private resolveChannel?: (channel: RTCDataChannel) => void;
  private current?: PeerDevice;
  private offerId?: string;
  private challenge: string = crypto.randomUUID();
  private authenticated = false;
  private confirmed = false;
  private messages: StorageBundle[] = [];
  private waiters: Array<(bundle: StorageBundle) => void> = [];
  private attempts = 0;

  static supported(): boolean { return typeof window !== "undefined" && "RTCPeerConnection" in window && "indexedDB" in window && !!globalThis.crypto?.subtle; }
  private connection(): RTCPeerConnection {
    if (!BrowserPairing.supported()) throw new Error("This browser does not support secure direct pairing.");
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.channelReady = new Promise(resolve => { this.resolveChannel = resolve; });
    this.pc.ondatachannel = event => this.attach(event.channel);
    this.pc.onconnectionstatechange = () => { if (["failed", "closed"].includes(this.pc?.connectionState ?? "")) this.authenticated = false; };
    return this.pc;
  }
  private attach(channel: RTCDataChannel): void {
    this.channel = channel; channel.binaryType = "arraybuffer";
    this.resolveChannel?.(channel); this.resolveChannel = undefined;
    channel.onmessage = event => { void this.onMessage(String(event.data)); };
  }
  private async gathered(kind: Signal["kind"], id: string, identityJwk: JsonWebKey): Promise<string> {
    const pc = this.pc!;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Local network candidate gathering timed out. Try again on the same network.")), 12_000);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === "complete") { clearTimeout(timer); resolve(); } };
      if (pc.iceGatheringState === "complete") { clearTimeout(timer); resolve(); }
    });
    const sdp = pc.localDescription?.sdp;
    if (!sdp || sdp.length > MAX_SIGNAL_BYTES) throw new Error("Could not create a bounded direct connection offer.");
    return encode({ v: VERSION, kind, id, created: Date.now(), expires: Date.now() + INVITE_TTL_MS, sdp, identity: identityJwk } satisfies Signal);
  }
  async createOffer(): Promise<string> {
    const local = await identity(); const pc = this.connection();
    this.attach(pc.createDataChannel("phrase-pack-v1", { ordered: true }));
    const id = crypto.randomUUID(); this.challenge = id; this.offerId = id; const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    return this.gathered("offer", id, local.jwk);
  }
  async acceptOffer(offerText: string): Promise<string> {
    this.attempts++;
    if (this.attempts > MAX_ATTEMPTS) throw new Error("Too many pairing attempts. Restart pairing to continue.");
    const offer = await verifySignal(offerText, "offer"); await recordAttempt(offer.id, true); this.challenge = offer.id;
    const local = await identity(); const pc = this.connection();
    await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    await this.channelReady;
    const answer = await pc.createAnswer(); await pc.setLocalDescription(answer);
    const signalText = await this.gathered("answer", offer.id, local.jwk);
    const peerId = await digest(canonicalJwk(offer.identity));
    this.current = { id: peerId, label: `Device ${peerId.slice(0, 6)}`, fingerprint: peerId.match(/.{1,4}/g)?.join(" ") ?? peerId, pairedAt: new Date().toISOString() };
    await this.startHandshake(offer.identity);
    return signalText;
  }
  async completeOffer(answerText: string): Promise<PeerDevice> {
    const answer = await verifySignal(answerText, "answer"); await recordAttempt(answer.id, true); this.challenge = answer.id;
    const local = await identity();
    if (answer.identity.x === local.jwk.x && answer.identity.y === local.jwk.y) throw new Error("Cannot pair a device with itself.");
    if (!this.pc?.localDescription || !this.offerId || answer.id !== this.offerId) throw new Error("This answer does not match your current invitation.");
    await this.pc.setRemoteDescription({ type: "answer", sdp: answer.sdp });
    const peerId = await digest(canonicalJwk(answer.identity));
    this.current = { id: peerId, label: `Device ${peerId.slice(0, 6)}`, fingerprint: peerId.match(/.{1,4}/g)?.join(" ") ?? peerId, pairedAt: new Date().toISOString() };
    await this.startHandshake(answer.identity);
    return this.current;
  }
  private async startHandshake(peerJwk: JsonWebKey): Promise<void> {
    const local = await identity();
    const packet: AuthMessage = { type: "auth", challenge: this.challenge, identity: local.jwk,
      signature: encode(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, local.privateKey, new TextEncoder().encode(this.challenge)))) };
    if (this.channel?.readyState === "open") this.channel.send(JSON.stringify(packet));
    this.channel!.onopen = () => this.channel!.send(JSON.stringify(packet));
    this.channel!.onmessage = event => { void this.onAuth(String(event.data), peerJwk); };
  }
  private async onAuth(raw: string, expected: JsonWebKey): Promise<void> {
    try {
      const message = JSON.parse(raw) as AuthMessage;
      if (message.type !== "auth" || message.challenge !== this.challenge || canonicalJwk(message.identity) !== canonicalJwk(expected)) return;
      const key = await crypto.subtle.importKey("jwk", message.identity, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      const sigRaw = decode<number[]>(message.signature);
      const signature = new Uint8Array(sigRaw);
      const peerId = await digest(canonicalJwk(message.identity));
      const db = await openDb();
      const revoked = await request<boolean | undefined>(db.transaction("revoked", "readonly").objectStore("revoked").get(`peer:${peerId}`));
      if (revoked || (this.current && this.current.id !== peerId)) { this.authenticated = false; this.channel?.close(); return; }
      this.authenticated = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, new TextEncoder().encode(this.challenge));
      if (this.authenticated && this.current) {
        this.channel!.onmessage = event => { void this.onMessage(String(event.data)); };
      }
    } catch { this.authenticated = false; }
  }
  device(): PeerDevice | undefined { return this.current; }
  async verify(deviceId: string, fingerprint: string): Promise<boolean> {
    this.confirmed = this.authenticated && this.current?.id === deviceId && this.current.fingerprint === fingerprint;
    if (this.confirmed && this.current) {
      const db = await openDb(); await request(db.transaction("paired", "readwrite").objectStore("paired").put(this.current, this.current.id));
    }
    return this.confirmed;
  }
  async send(bundle: StorageBundle): Promise<void> {
    if (!this.authenticated || !this.confirmed || this.channel?.readyState !== "open") throw new Error("Compare and confirm the paired device fingerprint before sharing.");
    const json = JSON.stringify({ type: "bundle", bundle });
    if (new TextEncoder().encode(json).byteLength > MAX_BUNDLE_BYTES) throw new Error("This phrase pack bundle exceeds the sharing limit.");
    this.channel.send(json);
  }
  private async onMessage(raw: string): Promise<void> {
    if (raw.length > MAX_BUNDLE_BYTES || !this.authenticated) return;
    try { const message = JSON.parse(raw) as { type?: string; bundle?: StorageBundle };
      if (message.type === "bundle" && message.bundle && this.validBundle(message.bundle)) {
        const waiter = this.waiters.shift(); if (waiter) waiter(message.bundle); else this.messages.push(message.bundle);
      }
    } catch { /* malformed peer data is discarded */ }
  }
  private validBundle(bundle: StorageBundle): boolean {
    if (bundle.schemaVersion !== 1 || !Array.isArray(bundle.packs) || bundle.packs.length > 100 || !Array.isArray(bundle.attempts) || bundle.attempts.length > 10_000 || !Array.isArray(bundle.grants) || bundle.grants.length > 500 || !Array.isArray(bundle.peerMetadata) || bundle.peerMetadata.length > 500) return false;
    return bundle.packs.every(pack => typeof pack.id === "string" && pack.id.length <= 128 && typeof pack.name === "string" && pack.name.length <= 160 && Array.isArray(pack.phrases) && pack.phrases.length <= 2_000 && pack.phrases.every(phrase => typeof phrase.id === "string" && phrase.id.length <= 128 && typeof phrase.text === "string" && phrase.text.length <= 2_000 && typeof phrase.meaning === "string" && phrase.meaning.length <= 2_000));
  }
  async receive(): Promise<StorageBundle | undefined> { if (!this.authenticated || !this.confirmed) throw new Error("Compare and confirm the paired device fingerprint before receiving."); return this.messages.shift() ?? new Promise(resolve => this.waiters.push(resolve)); }
  async disconnect(): Promise<void> { this.authenticated = false; this.confirmed = false; this.channel?.close(); this.pc?.close(); this.channel = undefined; this.pc = undefined; this.channelReady = undefined; this.resolveChannel = undefined; this.current = undefined; this.offerId = undefined; }
  async revoke(deviceId: string): Promise<void> {
    const db = await openDb(); const tx = db.transaction(["paired", "revoked"], "readwrite");
    await request(tx.objectStore("paired").delete(deviceId)); await request(tx.objectStore("revoked").put(true, `peer:${deviceId}`));
    if (this.current?.id === deviceId) await this.disconnect();
  }
  async listPaired(): Promise<PeerDevice[]> { const db = await openDb(); return request(db.transaction("paired", "readonly").objectStore("paired").getAll()); }
}

