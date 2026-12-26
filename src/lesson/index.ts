import type { Attempt, FeedbackMode, Phrase, ScreenContext, ScreenModule } from "../core/contracts";
import { alignWords, tokenizeWords, type WordMatch } from "./feedback";

const FALLBACK_PHRASES: Phrase[] = [
  { id: "lesson-es-cafe-hola", locale: "es-ES", text: "Hola, buenos días.", meaning: "Hello, good morning.", guide: "OH-lah, BWEH-nohs DEE-ahs" },
  { id: "lesson-es-cafe-coffee", locale: "es-ES", text: "Quisiera un café, por favor.", meaning: "I would like a coffee, please.", guide: "kee-see-EH-rah oon kah-FEH, por fah-VOR" },
  { id: "lesson-es-cafe-milk", locale: "es-ES", text: "Con leche, por favor.", meaning: "With milk, please.", guide: "kohn LEH-cheh, por fah-VOR" },
  { id: "lesson-es-cafe-water", locale: "es-ES", text: "¿Tiene agua? ", meaning: "Do you have water?", guide: "tee-EH-neh AH-gwah" },
  { id: "lesson-es-cafe-thanks", locale: "es-ES", text: "Muchas gracias.", meaning: "Thank you very much.", guide: "MOO-chahs GRAH-see-ahs" },
  { id: "lesson-es-cafe-bill", locale: "es-ES", text: "La cuenta, por favor.", meaning: "The bill, please.", guide: "lah KWEHN-tah, por fah-VOR" },
];

type Phase = "ready" | "recording" | "recorded" | "comparing" | "result";

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `attempt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function button(label: string, action: () => void, className = "") {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  if (className) element.className = className;
  element.addEventListener("click", action);
  return element;
}

function markTarget(text: string, matches: WordMatch): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const words = text.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) ?? [];
  let targetIndex = 0;
  words.forEach((part) => {
    if (!/[\p{L}\p{N}]/u.test(part)) { fragment.append(document.createTextNode(part)); return; }
    const span = document.createElement("span");
    const isMatched = matches.matchedTargetIndexes.includes(targetIndex);
    span.className = isMatched ? "ll-word ll-word--heard" : "ll-word ll-word--missed";
    span.textContent = part;
    span.setAttribute("aria-label", `${part}: ${isMatched ? "heard" : "not heard"}`);
    fragment.append(span);
    targetIndex++;
  });
  return fragment;
}

export function mountLesson(context: ScreenContext): () => void {
  const { root, catalog, speech, storage, clock } = context;
  const style = document.createElement("style");
  style.textContent = `
    .ll{--ink:#20352f;--soft:#66746d;color:var(--ink)}.ll-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}.ll-progress{font-size:.92rem;color:var(--soft);font-weight:650}.ll-track{height:6px;border-radius:8px;background:#e8eee9;margin:.8rem 0 1.4rem;overflow:hidden}.ll-track span{height:100%;display:block;background:#237a68;transition:width .2s}.ll-card{padding:clamp(1.2rem,4vw,2rem);background:#f7f8f4;border:1px solid #e6e9e2;border-radius:20px}.ll-phrase{font-size:clamp(1.7rem,6vw,2.7rem);line-height:1.2;margin:.5rem 0 1rem}.ll-guide{display:inline-block;color:#205d51;background:#e4f0e9;border-radius:10px;padding:.4rem .7rem;font-weight:650;letter-spacing:.02em}.ll-meaning{font-size:1.08rem;margin:.9rem 0}.ll-actions{display:flex;flex-wrap:wrap;gap:.65rem;margin-top:1.1rem}.ll-actions button{flex:1 1 130px}.ll-secondary{background:#e8eee9!important;color:#20352f!important}.ll-status{font-size:.92rem;color:var(--soft);margin:.75rem 0 0}.ll-mode{padding:.35rem .65rem;background:#edf2ed;border-radius:999px;font-weight:650;color:#315b50;white-space:nowrap}.ll-result{margin-top:1rem;padding:1rem;border-radius:14px;background:#f0f5f0}.ll-result p{margin:.35rem 0}.ll-word{border-radius:4px;padding:0 .04em}.ll-word--heard{background:#d7eee0;color:#155f42}.ll-word--missed{background:#f8e4d8;color:#8b3e20;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}.ll-transcript{color:#43534c;font-style:italic}.ll-sticky{position:sticky;bottom:0;padding:1rem 0 .25rem;background:linear-gradient(transparent,#fff 20%)}.ll-nav{display:flex;justify-content:space-between;gap:.6rem;margin-top:1rem}.ll-nav button{min-width:110px}.ll-warning{color:#803f1e}.ll-small{font-size:.88rem;color:var(--soft)}
    @media(max-width:680px){.ll-sticky{position:sticky;bottom:-1.2rem;margin:0 -1.2rem;padding:.8rem 1.2rem 1rem;background:#fff;border-top:1px solid #eceee9}.ll-nav button{flex:1}.ll-card{padding:1.2rem}}
  `;
  root.append(style);
  const panel = document.createElement("section"); panel.className = "ll"; panel.setAttribute("aria-label", "Mini lesson"); root.append(panel);

  let phrases: Phrase[] = [];
  let index = 0;
  let phase: Phase = "ready";
  let recognitionAvailable = false;
  let activeMode: FeedbackMode = "self-check";
  let transcript = "";
  let match: WordMatch | undefined;
  let message = "Listen to the model, then record a take when you’re ready.";
  let working = false;
  let disposed = false;
  let captureStarted = false;

  const render = () => {
    if (disposed) return;
    panel.replaceChildren();
    const phrase = phrases[index];
    if (!phrase) return;
    const head = document.createElement("div"); head.className = "ll-head";
    const title = document.createElement("h2"); title.textContent = "Mini lesson"; title.style.margin = "0";
    const status = document.createElement("span"); status.className = "ll-mode";
    status.textContent = phase === "result"
      ? (activeMode === "word-match" ? "Mode · local word match" : "Mode · self-check")
      : (recognitionAvailable ? "Mode · local word match" : "Mode · self-check");
    head.append(title, status);
    const progress = document.createElement("div"); progress.className = "ll-progress"; progress.textContent = `Café · ${index + 1} of ${phrases.length}`;
    const track = document.createElement("div"); track.className = "ll-track"; track.setAttribute("role", "progressbar"); track.setAttribute("aria-valuemin", "1"); track.setAttribute("aria-valuemax", String(phrases.length)); track.setAttribute("aria-valuenow", String(index + 1));
    const fill = document.createElement("span"); fill.style.width = `${((index + 1) / phrases.length) * 100}%`; track.append(fill);
    const card = document.createElement("article"); card.className = "ll-card";
    const label = document.createElement("p"); label.className = "eyebrow"; label.textContent = "Say it in Spanish";
    const words = document.createElement("p"); words.className = "ll-phrase";
    if (match) words.append(markTarget(phrase.text, match)); else words.textContent = phrase.text;
    const meaning = document.createElement("p"); meaning.className = "ll-meaning"; meaning.textContent = phrase.meaning;
    const guide = document.createElement("p"); guide.className = "ll-guide"; guide.textContent = phrase.guide ?? "Pronunciation guide unavailable";
    card.append(label, words, meaning, guide);

    const actions = document.createElement("div"); actions.className = "ll-actions";
    const model = button("▶ Hear model", () => { void run(async () => { await speech.speak(phrase.text, phrase.locale); message = "Model played. You can record whenever you’re ready."; }); }, "ll-secondary");
    const record = phase === "recording"
      ? button("■ Stop recording", () => { void stopRecording(); })
      : button("● Record", () => { void startRecording(); });
    record.disabled = working || phase === "comparing";
    const compare = button("Compare take", () => { void compareTake(); }, "ll-secondary");
    compare.disabled = phase !== "recorded" || working;
    model.disabled = working;
    actions.append(model, record, compare);
    card.append(actions);

    const note = document.createElement("p"); note.className = `ll-status${message.startsWith("Could not") ? " ll-warning" : ""}`; note.setAttribute("aria-live", "polite"); note.textContent = message;
    card.append(note);
    if (phase === "result" && activeMode === "word-match" && match) {
      const result = document.createElement("div"); result.className = "ll-result";
      const score = document.createElement("p");
      score.textContent = `Word match · ${match.matchedWords} of ${match.targetWords} words · ${match.percent}%`;
      const spoken = document.createElement("p"); spoken.className = "ll-transcript"; spoken.textContent = `Heard: “${transcript}”`;
      const key = document.createElement("p"); key.className = "ll-small"; key.textContent = "Green words matched in order; underlined words were missed.";
      result.append(score, spoken, key); card.append(result);
    }
    if (phase === "result" && activeMode === "self-check") {
      const result = document.createElement("div"); result.className = "ll-result";
      const prompt = document.createElement("p"); prompt.textContent = "Compare your replay with the model. Did it match?";
      result.append(prompt);
      const checks = document.createElement("div"); checks.className = "ll-actions";
      checks.append(button("Yes, it matched", () => { void commit({ confirmed: true }, true); }), button("Try again", () => { void commit({ confirmed: false }, false); }, "ll-secondary"));
      result.append(checks); card.append(result);
    }
    const sticky = document.createElement("div"); sticky.className = "ll-sticky";
    if (phase === "result" && activeMode === "word-match") {
      sticky.append(button("Try again", () => { void commit({ matchedWords: match?.matchedWords ?? 0, targetWords: match?.targetWords ?? 0, percent: match?.percent ?? 0 }, false); }, "ll-secondary"));
      sticky.append(button(index === phrases.length - 1 ? "Save result & repeat lesson" : "Save result & next", () => { void commit({ matchedWords: match?.matchedWords ?? 0, targetWords: match?.targetWords ?? 0, percent: match?.percent ?? 0 }, true); }));
    } else {
      const nav = document.createElement("div"); nav.className = "ll-nav";
      nav.append(button("← Previous", () => move(-1), "ll-secondary"));
      nav.append(button("Next phrase →", () => move(1), "ll-secondary"));
      sticky.append(nav);
    }
    panel.append(head, progress, track, card, sticky);
  };

  async function run(task: () => Promise<void>) {
    if (working || disposed) return;
    working = true; render();
    try { await task(); }
    catch (error) { message = `Could not complete that action: ${error instanceof Error ? error.message : String(error)}`; }
    finally { working = false; render(); }
  }

  async function startRecording() {
    await run(async () => {
      await speech.startCapture(); captureStarted = true; phase = "recording"; match = undefined; transcript = ""; message = "Recording. Say the phrase, then stop.";
    });
  }

  async function stopRecording() {
    await run(async () => {
      if (!captureStarted) return;
      await speech.stopCapture(); captureStarted = false; phase = "recorded"; message = "Take saved temporarily. Compare it with the model.";
    });
  }

  async function compareTake() {
    await run(async () => {
      phase = "comparing"; render();
      await speech.speak(phrases[index].text, phrases[index].locale);
      await speech.replayTake();
      const heard = recognitionAvailable ? await speech.transcribeLocally(phrases[index].locale) : undefined;
      if (heard?.trim() && tokenizeWords(heard).length) {
        transcript = heard.trim(); match = alignWords(phrases[index].text, transcript); activeMode = "word-match";
        message = "Transcript ready. Review the aligned words and choose what to do next.";
      } else {
        transcript = ""; match = undefined; activeMode = "self-check";
        message = "No usable local transcript. Listen to both and make your own check.";
      }
      phase = "result";
    });
  }

  async function commit(result: Attempt["result"], advance: boolean) {
    if (working || phase !== "result") return;
    working = true;
    const phrase = phrases[index];
    const attempt: Attempt = {
      id: makeId(), phraseId: phrase.id, phraseRevision: phrase.revision ?? 1,
      timestamp: clock.now().toISOString(), localDay: clock.localDay(), feedbackMode: activeMode, result,
    };
    try {
      await storage.upsert("attempts", attempt);
      message = advance ? "Saved. Nice work — moving on." : "Saved. Give it another try when you’re ready.";
      if (advance) { index = index === phrases.length - 1 ? 0 : index + 1; }
      phase = "ready"; match = undefined; transcript = "";
    } catch (error) {
      message = `Could not save this result: ${error instanceof Error ? error.message : String(error)}`;
    } finally { working = false; render(); }
  }

  function move(amount: number) {
    if (phase === "recording" || working) return;
    index = (index + amount + phrases.length) % phrases.length;
    phase = "ready"; match = undefined; transcript = ""; message = "Listen to the model, then record a take when you’re ready."; render();
  }

  async function initialize() {
    try {
      const lesson = catalog.getLesson("es-ES", "cafe");
      const supplied = catalog.getPhrases(lesson.phraseIds);
      phrases = supplied.length >= 6 ? supplied.slice(0, 6) : FALLBACK_PHRASES;
    } catch { phrases = FALLBACK_PHRASES; }
    try { recognitionAvailable = (await speech.capability(phrases[0].locale)).recognition === "local"; }
    catch { recognitionAvailable = false; }
    render();
  }

  void initialize();
  return () => {
    disposed = true;
    if (captureStarted) void speech.stopCapture().catch(() => undefined);
    void speech.dispose().catch(() => undefined);
    style.remove(); panel.remove();
  };
}

export const lessonScreen: ScreenModule = { mount: mountLesson };
export { alignWords, tokenizeWords } from "./feedback";
