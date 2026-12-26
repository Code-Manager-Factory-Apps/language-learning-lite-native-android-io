import type { DialogueTurn, Lesson, Phrase, ScreenContext, ScreenModule } from "../core/contracts";

const EXCHANGE_COUNT = 4;

/** Build a short recall role-play when a lesson has no authored dialogue turns. */
export function recallTurns(lesson: Lesson, phrases: readonly Phrase[]): DialogueTurn[] {
  const phraseById = new Map(phrases.map((phrase) => [phrase.id, phrase]));
  const authored = lesson.turns.filter((turn) => turn.allowedReplyIds.some((id) => phraseById.has(id)));
  const turns = [...authored];
  const usable = lesson.phraseIds.map((id) => phraseById.get(id)).filter((phrase): phrase is Phrase => Boolean(phrase));
  for (const phrase of usable) {
    if (turns.length >= EXCHANGE_COUNT) break;
    if (turns.some((turn) => turn.allowedReplyIds.includes(phrase.id))) continue;
    turns.push({
      partnerLine: `You need to say: ${phrase.meaning}`,
      meaning: phrase.meaning,
      hint: `A phrase you learned: ${phrase.text}`,
      allowedReplyIds: [phrase.id],
    });
  }
  return turns.slice(0, EXCHANGE_COUNT);
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function makeButton(label: string, action: () => void, className = "dialogue-button"): HTMLButtonElement {
  const button = node("button", className, label);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

export const dialogueScreen: ScreenModule = {
  mount(context: ScreenContext) {
    const { root, catalog, speech, navigation } = context;
    let active = true;
    let turnIndex = 0;
    let hintOpen = false;
    let busy = false;
    let note = "";
    let listening = false;
    let locale = catalog.languages()[0]?.locale ?? "es-ES";
    let scenario = catalog.scenarios(locale)[0]?.id ?? "cafe";
    let lesson = catalog.getLesson(locale, scenario);
    let phraseMap = new Map(catalog.getPhrases(lesson.phraseIds).map((phrase) => [phrase.id, phrase]));
    let turns = recallTurns(lesson, [...phraseMap.values()]);
    let capability: Awaited<ReturnType<typeof speech.capability>> | undefined;
    let completed = false;

    const style = node("style");
    style.textContent = `.dialogue{max-width:760px;margin:0 auto;padding:clamp(1rem,4vw,2rem);color:#202b2a}.dialogue-card{background:#fff;border:1px solid #e6e5df;border-radius:22px;padding:clamp(1.15rem,4vw,2rem);margin-top:1rem}.dialogue-meta{color:#53716a;font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}.dialogue-line{font-size:clamp(1.4rem,4vw,2rem);line-height:1.3;margin:.5rem 0}.dialogue-controls{display:flex;flex-wrap:wrap;gap:.65rem;margin-top:1rem}.dialogue-button{min-height:48px;padding:.7rem 1rem;border:0;border-radius:14px;background:#176e61;color:#fff;font:inherit;cursor:pointer}.dialogue-button.secondary{background:#edf1ed;color:#243b35}.dialogue-button:focus-visible,.dialogue-select:focus-visible{outline:3px solid #d99345;outline-offset:2px}.dialogue-select{display:block;width:100%;margin:.65rem 0 0;padding:.85rem 1rem;border:1px solid #d9dfda;border-radius:14px;background:#fff;color:#202b2a;text-align:left;font:inherit;cursor:pointer}.dialogue-select:hover{background:#f4f8f4}.dialogue-hint{margin:.75rem 0;padding:.85rem 1rem;border-left:4px solid #d99345;background:#fff8ee;border-radius:8px}.dialogue-status{min-height:1.5rem;color:#52655e}.dialogue-choice-label{font-weight:700;margin:1.25rem 0 .4rem}.dialogue-top{display:flex;justify-content:space-between;align-items:center;gap:1rem}.dialogue-top select{min-height:44px;max-width:48%;font:inherit;border:1px solid #ccd5ce;border-radius:10px;padding:.4rem}.dialogue-progress{height:8px;background:#e8ede8;border-radius:8px;overflow:hidden}.dialogue-progress span{display:block;height:100%;background:#176e61;transition:width .2s}@media(max-width:600px){.dialogue-top{align-items:flex-start;flex-direction:column}.dialogue-top select{max-width:100%;width:100%}}`;
    const view = node("main", "dialogue");
    const top = node("div", "dialogue-top");
    const titleWrap = node("div");
    titleWrap.append(node("p", "dialogue-meta", "Guided dialogue"), node("h1", undefined, "A few words, together"));
    const selectors = node("div", "dialogue-controls");
    const languageSelect = node("select");
    languageSelect.setAttribute("aria-label", "Target language");
    for (const item of catalog.languages()) {
      const option = node("option", undefined, item.name); option.value = item.locale; option.selected = item.locale === locale; languageSelect.append(option);
    }
    const scenarioSelect = node("select");
    scenarioSelect.setAttribute("aria-label", "Travel situation");
    selectors.append(languageSelect, scenarioSelect);
    top.append(titleWrap, selectors);
    const card = node("section", "dialogue-card");
    card.setAttribute("aria-label", "Conversation practice");
    const progress = node("div", "dialogue-progress"); progress.setAttribute("aria-hidden", "true");
    const progressBar = node("span"); progress.append(progressBar);
    const step = node("p", "dialogue-meta");
    const partnerLine = node("p", "dialogue-line");
    const meaning = node("p", "muted");
    const hint = node("p", "dialogue-hint"); hint.hidden = true;
    const controls = node("div", "dialogue-controls");
    const choices = node("div");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", "Choose your response");
    const status = node("p", "dialogue-status"); status.setAttribute("aria-live", "polite");
    card.append(progress, step, partnerLine, meaning, hint, controls, choices, status);
    view.append(top, card);
    root.append(style, view);

    function loadScenario() {
      scenarioSelect.replaceChildren();
      for (const item of catalog.scenarios(locale)) {
        const option = node("option", undefined, item.name); option.value = item.id; option.selected = item.id === scenario; scenarioSelect.append(option);
      }
      if (!catalog.scenarios(locale).some((item) => item.id === scenario)) scenario = catalog.scenarios(locale)[0]?.id ?? "cafe";
    }
    function refreshLesson(reset = true) {
      lesson = catalog.getLesson(locale, scenario);
      phraseMap = new Map(catalog.getPhrases(lesson.phraseIds).map((phrase) => [phrase.id, phrase]));
      turns = recallTurns(lesson, [...phraseMap.values()]);
      if (reset) { turnIndex = 0; completed = false; hintOpen = false; note = ""; listening = false; }
      render();
    }
    function render() {
      if (!active) return;
      const turn = turns[turnIndex];
      controls.replaceChildren(); choices.replaceChildren();
      status.textContent = note;
      if (completed) {
        progressBar.style.width = "100%";
        step.textContent = "Conversation complete";
        partnerLine.textContent = "Nice work. You made it through the conversation.";
        meaning.textContent = "Four exchanges completed. You can try the same situation again.";
        hint.hidden = true;
        controls.append(makeButton("Start again", () => { turnIndex = 0; completed = false; hintOpen = false; note = ""; render(); }));
        controls.append(makeButton("Choose another situation", () => navigation.go("lesson"), "dialogue-button secondary"));
        return;
      }
      if (!turn) {
        progressBar.style.width = "0%";
        step.textContent = "Ready when you are";
        partnerLine.textContent = "This lesson does not have phrases to practice yet.";
        meaning.textContent = "Choose another language or situation, or return when lesson phrases are available.";
        hint.hidden = true;
        controls.append(makeButton("Restart dialogue", () => { turnIndex = 0; refreshLesson(false); }, "dialogue-button secondary"));
        return;
      }
      progressBar.style.width = `${(turnIndex / EXCHANGE_COUNT) * 100}%`;
      step.textContent = `Exchange ${turnIndex + 1} of ${EXCHANGE_COUNT}`;
      partnerLine.textContent = turn.partnerLine;
      meaning.textContent = turn.meaning;
      hint.textContent = turn.hint;
      hint.hidden = !hintOpen;
      const play = makeButton("Hear partner", () => { void speakPartner(turn.partnerLine); }, "dialogue-button secondary");
      const hintButton = makeButton(hintOpen ? "Hide hint" : "Show hint", () => { hintOpen = !hintOpen; render(); }, "dialogue-button secondary");
      controls.append(play, hintButton);
      const practiceButton = makeButton(listening ? "Stop speech practice" : "Practice speaking", () => { void toggleSpeechPractice(); }, "dialogue-button secondary");
      controls.append(practiceButton);
      const prompt = node("p", "dialogue-choice-label", capability?.recognition === "local" ? "Or choose the phrase you said" : "Choose your response");
      choices.append(prompt);
      for (const id of turn.allowedReplyIds) {
        const phrase = phraseMap.get(id);
        if (!phrase) continue;
        const option = makeButton(phrase.text, () => acceptReply(phrase), "dialogue-select");
        option.setAttribute("aria-label", `${phrase.text} — ${phrase.meaning}`);
        const caption = node("span", "muted", phrase.meaning);
        option.append(node("br"), caption);
        choices.append(option);
      }
      if (!turn.allowedReplyIds.some((id) => phraseMap.has(id))) {
        const empty = node("p", "muted", "No matching lesson phrase was found for this exchange."); choices.append(empty);
      }
    }
    async function speakPartner(text: string) {
      try { await speech.speak(text, locale); }
      catch (error) { note = `Audio playback unavailable: ${String(error)}`; render(); }
    }
    function acceptReply(phrase: Phrase) {
      if (busy) return;
      busy = true;
      listening = false;
      void speech.dispose().catch(() => undefined).finally(() => {
        if (!active) return;
        turnIndex += 1;
        hintOpen = false;
        note = `Response: ${phrase.text}`;
        completed = turnIndex >= turns.length || turnIndex >= EXCHANGE_COUNT;
        busy = false;
        render();
      });
    }
    async function toggleSpeechPractice() {
      if (busy) return;
      if (!listening) {
        try {
          await speech.startCapture();
          if (!active) { await speech.dispose(); return; }
          listening = true; note = "Listening. Say one of the lesson responses, then stop to review."; render();
        } catch (error) { note = `Speech practice is unavailable here. You can choose a response below. ${String(error)}`; render(); }
        return;
      }
      busy = true;
      try {
        await speech.stopCapture();
        const transcript = capability?.recognition === "local" ? await speech.transcribeLocally(locale) : undefined;
        if (transcript) {
          const match = turns[turnIndex]?.allowedReplyIds.map((id) => phraseMap.get(id)).find((phrase) => phrase && normalize(phrase.text) === normalize(transcript));
          if (match) { busy = false; acceptReply(match); return; }
          note = `I heard “${transcript}”. Try again or choose your response below.`;
        } else {
          try { await speech.replayTake(); note = "Take replayed. Choose the phrase you said below to continue."; }
          catch { note = "Take ready. Choose the phrase you said below to continue."; }
        }
      } catch (error) { note = `Speech practice ended: ${String(error)}`; }
      finally { listening = false; busy = false; render(); }
    }
    languageSelect.addEventListener("change", () => {
      locale = languageSelect.value as typeof locale;
      scenario = catalog.scenarios(locale)[0]?.id ?? scenario;
      loadScenario(); refreshLesson();
      void speech.dispose();
    });
    scenarioSelect.addEventListener("change", () => { scenario = scenarioSelect.value as typeof scenario; refreshLesson(); void speech.dispose(); });
    loadScenario();
    render();
    void speech.capability(locale).then((value) => { if (active) { capability = value; render(); } }).catch(() => { if (active) render(); });
    return () => {
      active = false;
      void speech.dispose().catch(() => undefined);
      root.replaceChildren();
    };
  },
};

export default dialogueScreen;
