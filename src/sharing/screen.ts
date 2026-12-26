import type { PeerDevice, PhrasePack, ScreenContext, ScreenModule } from "../core/contracts";
import { createSharingStorage, type ShareGrant } from "./sync";
import { drawInviteQr } from "./qr";

type Detector = { detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>> };
type BarcodeWindow = Window & { BarcodeDetector?: new (options?: { formats: string[] }) => Detector };

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function field(label: string, checked = false): HTMLLabelElement {
  const wrapper = node("label", undefined, "share-choice");
  const input = node("input"); input.type = "checkbox"; input.checked = checked;
  wrapper.append(input, document.createTextNode(label)); return wrapper;
}

export const sharingScreen: ScreenModule = {
  mount(context: ScreenContext) {
    const { root, peers, storage } = context;
    const scoped = createSharingStorage(storage, "this-device");
    const panel = node("div", undefined, "sharing-screen");
    const style = node("style");
    style.textContent = ".sharing-screen{display:grid;gap:1rem}.sharing-screen h1,.sharing-screen h2,.sharing-screen h3{margin:.25rem 0}.share-actions,.share-card,.share-peer{display:grid;gap:.7rem;border:1px solid #e6e5df;border-radius:16px;padding:1rem}.share-actions{display:flex}.share-peer{margin:.8rem 0}.share-choice{display:flex;align-items:center;gap:.6rem;min-height:40px}.share-choice input{width:20px;height:20px;accent-color:#176e61}.share-danger{background:#7b352e}.share-preview{padding:1rem;border-radius:12px;background:#f6f5f0}.share-ok{color:#176e61}.share-warning{color:#8a4c0d}.invite-code{display:block;overflow-wrap:anywhere;padding:1rem;background:#f3f5f2;border-radius:10px;font-size:1.15rem}.invite-qr{width:min(100%,240px);height:auto;image-rendering:pixelated;justify-self:start}input[type=text]{min-height:48px;padding:.7rem;border:1px solid #aaa;border-radius:12px;font:inherit;width:100%}.sharing-screen button{justify-self:start}";
    document.head.append(style);
    const heading = node("h1", "Share directly");
    const intro = node("p", "Pair nearby devices, then choose exactly which phrase packs or progress snapshots each friend may receive.", "muted");
    const notice = node("p", "No account or cloud service is used. Received progress stays in a separate friend snapshot.", "muted");
    const actions = node("div", undefined, "share-actions");
    const inviteButton = node("button", "Create invite"); inviteButton.type = "button";
    const inviteArea = node("div", undefined, "share-card");
    const joinArea = node("div", undefined, "share-card");
    const joinTitle = node("h2", "Join a friend");
    const joinInput = node("input"); joinInput.type = "text"; joinInput.autocomplete = "off"; joinInput.placeholder = "Paste invite or room code"; joinInput.setAttribute("aria-label", "Invite or room code");
    const joinButton = node("button", "Pair with code"); joinButton.type = "button";
    const scanButton = node("button", "Scan QR with camera"); scanButton.type = "button";
    const scanStatus = node("p", "Camera scanning uses your device and requires browser or app camera permission.", "muted");
    const video = node("video"); video.playsInline = true; video.muted = true; video.hidden = true;
    const listHeading = node("h2", "Paired devices");
    const list = node("div");
    const status = node("p", "", "muted"); status.setAttribute("role", "status");
    joinArea.append(joinTitle, joinInput, node("br"), joinButton, scanButton, scanStatus, video);
    actions.append(inviteButton); panel.append(heading, intro, notice, actions, inviteArea, joinArea, listHeading, list, status);
    root.replaceChildren(panel);
    let activeStream: MediaStream | undefined;
    let scanning = false;
    let disposed = false;

    const report = (message: string) => { status.textContent = message; };
    const packSection = async (peer: PeerDevice, parent: HTMLElement) => {
      const packArea = node("div", undefined, "grant-packs");
      packArea.append(node("h3", "Allow these phrase packs"));
      const packs = await storage.list<PhrasePack>("packs");
      const current = await storage.get<ShareGrant>("grants", `grant:${peer.id}`);
      const checks = packs.map((pack) => {
        const choice = field(`${pack.name} · ${pack.phrases.length} phrases`, current?.packIds.includes(pack.id) ?? false);
        choice.dataset.packId = pack.id; packArea.append(choice); return choice;
      });
      if (!packs.length) packArea.append(node("p", "Create a phrase pack first to share it.", "muted"));
      const progress = field("Allow progress snapshot", current?.progress ?? false);
      packArea.append(progress);
      const save = node("button", "Save sharing choices"); save.type = "button";
      save.addEventListener("click", async () => {
        try {
          const ids = checks.filter((check) => check.querySelector("input")?.checked).map((check) => check.dataset.packId!).filter(Boolean);
          await scoped.grant(peer, ids, !!progress.querySelector("input")?.checked);
          report(`Sharing choices saved for ${peer.label}.`);
        } catch { report("Could not save sharing choices."); }
      });
      packArea.append(save);
      const sync = node("button", "Send approved updates"); sync.type = "button";
      sync.addEventListener("click", async () => {
        try {
          const bundle = await scoped.bundleFor(peer.id);
          await peers.send(peer.id, bundle);
          report(bundle.packs.length || bundle.attempts.length ? `Sent ${bundle.packs.length} pack(s) and ${bundle.attempts.length} progress item(s) to ${peer.label}.` : "Nothing is approved for this peer yet.");
        } catch (error) { report(error instanceof Error ? error.message : "Could not send updates."); }
      });
      const receive = node("button", "Check for shared items"); receive.type = "button";
      receive.addEventListener("click", async () => {
        try {
          const incoming = await peers.receive(peer.id);
          if (!incoming) { report("No new items from this friend."); return; }
          const preview = await scoped.preview(incoming);
          const summary = node("div", undefined, "share-preview");
          summary.append(node("h3", "Review before adding"));
          summary.append(node("p", `${preview.packs.length} phrase pack(s), ${preview.packs.reduce((n, pack) => n + pack.phrases.length, 0)} phrases, and ${preview.attempts.length} progress item(s).`));
          for (const pack of preview.packs) summary.append(node("p", `${pack.name} · ${pack.locale} · ${pack.phrases.length} phrases`));
          const accept = node("button", "Accept shared items"); accept.type = "button";
          accept.addEventListener("click", async () => {
            try { const result = await scoped.accept(peer, preview); summary.remove(); report(`Added ${result.packs} pack(s). Friend progress is kept separate.`); }
            catch (error) { report(error instanceof Error ? error.message : "Could not accept this share."); }
          });
          summary.append(accept); packArea.append(summary);
        } catch (error) { report(error instanceof Error ? error.message : "The incoming share was rejected."); }
      });
      const unpair = node("button", "Unpair and stop sync"); unpair.type = "button"; unpair.className = "share-danger";
      unpair.addEventListener("click", async () => {
        try { await peers.disconnect(peer.id); await peers.revoke(peer.id); await storage.remove("grants", `grant:${peer.id}`); report(`${peer.label} is unpaired. Future sync is stopped; copies already received stay on each device.`); await refresh(); }
        catch { report("Could not unpair this device."); }
      });
      packArea.append(sync, receive, unpair); parent.append(packArea);
    };

    const refresh = async () => {
      list.replaceChildren();
      try {
        const paired = await peers.listPaired();
        if (paired.length > 30) { report("This device has more than 30 paired peers. Remove one before continuing."); return; }
        if (!paired.length) { list.append(node("p", "No paired devices yet.", "muted")); return; }
        for (const peer of paired) {
          const card = node("article", undefined, "share-peer");
          card.append(node("h3", peer.label), node("p", `Fingerprint: ${peer.fingerprint}`, "muted"));
          const verified = await peers.verify(peer.id, peer.fingerprint);
          card.append(node("p", verified ? "Verified connection" : "Fingerprint needs verification", verified ? "share-ok" : "share-warning"));
          await packSection(peer, card); list.append(card);
        }
      } catch { list.append(node("p", "Peer sharing is unavailable in this runtime.", "muted")); }
    };
    const pair = async (code: string) => {
      if (!code.trim()) { report("Enter an invite or room code first."); return; }
      try {
        const peer = await peers.join(code.trim());
        if ((await peers.listPaired()).length > 30) { await peers.revoke(peer.id); report("The 30-device group limit has been reached."); return; }
        const accepted = await peers.verify(peer.id, peer.fingerprint);
        if (!accepted) { report("Pairing paused: verify the matching fingerprint on both devices."); return; }
        report(`Paired with ${peer.label}. Choose what to share below.`); await refresh();
      } catch (error) { report(error instanceof Error ? error.message : "Could not join this invite."); }
    };
    joinButton.addEventListener("click", () => { void pair(joinInput.value); });
    joinInput.addEventListener("keydown", (event) => { if (event.key === "Enter") void pair(joinInput.value); });
    inviteButton.addEventListener("click", async () => {
      inviteArea.replaceChildren();
      try {
        const invite = await peers.invite();
        inviteArea.append(node("h2", "Invite a nearby friend"), node("p", `Share this one-use invite before it expires: ${new Date(invite.expiresAt).toLocaleTimeString()}`));
        const code = node("code", invite.code, "invite-code"); code.tabIndex = 0;
        const qr = node("canvas"); qr.className = "invite-qr"; qr.setAttribute("role", "img"); qr.setAttribute("aria-label", "QR code for the one-use invite");
        const hasQr = drawInviteQr(qr, invite.code);
        const copy = node("button", "Copy invite"); copy.type = "button";
        copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(invite.code); report("Invite copied."); } catch { report("Select and copy the invite code manually."); } });
        inviteArea.append(code);
        if (hasQr) inviteArea.append(qr);
        else inviteArea.append(node("p", "This invite is too long for the built-in QR display. Use the copy button or enter the invite manually.", "muted"));
        inviteArea.append(copy);
      } catch (error) { report(error instanceof Error ? error.message : "Could not create an invite."); }
    });
    scanButton.addEventListener("click", async () => {
      const Barcode = (window as BarcodeWindow).BarcodeDetector;
      if (!Barcode || !navigator.mediaDevices?.getUserMedia) { report("QR scanning is not supported by this browser. Paste the invite code instead."); return; }
      if (scanning) { scanning = false; activeStream?.getTracks().forEach((track) => track.stop()); activeStream = undefined; video.hidden = true; scanButton.textContent = "Scan QR with camera"; return; }
      try {
        activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        video.srcObject = activeStream; video.hidden = false; await video.play(); scanning = true; scanButton.textContent = "Stop scanning";
        const detector = new Barcode({ formats: ["qr_code"] });
        const scan = async () => {
          if (!scanning || disposed) return;
          try { const codes = await detector.detect(video); if (codes[0]?.rawValue) { scanning = false; joinInput.value = codes[0].rawValue; activeStream?.getTracks().forEach((track) => track.stop()); activeStream = undefined; video.hidden = true; scanButton.textContent = "Scan QR with camera"; await pair(joinInput.value); return; } } catch { /* camera frames may be unavailable while starting */ }
          requestAnimationFrame(() => { void scan(); });
        };
        void scan();
      } catch { report("Camera access was denied or unavailable. Paste the invite code instead."); }
    });
    void refresh();
    return () => { disposed = true; scanning = false; activeStream?.getTracks().forEach((track) => track.stop()); style.remove(); };
  },
};
