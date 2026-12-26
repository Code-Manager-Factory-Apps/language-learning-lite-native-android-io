import type { Locale, ScenarioId, ScreenModule } from "../core/contracts";
import { ROUTES } from "../core/router";
import "../styles/shell.css";

const localeNames: Record<Locale, string> = { "es-ES": "Spanish", "fr-FR": "French", "de-DE": "German" };
const scenarioLabels: Record<ScenarioId, string> = {
  greetings: "Greetings", cafe: "Café and ordering", directions: "Directions", transport: "Transport", shopping: "Shopping", emergencies: "Emergencies",
};
const primaryRoutes = ROUTES.filter(({ id }) => ["home", "review", "progress", "packs"].includes(id));

type Selection = { locale: Locale; scenario: ScenarioId };

/** Mount the shared accessible frame and the language/scenario home experience. */
export const homeScreen: ScreenModule = {
  mount(context) {
    const { root, route, catalog, navigation, storage } = context;
    const shell = document.createElement("div"); shell.className = "ll-shell";
    const header = document.createElement("header"); header.className = "ll-header";
    const brand = document.createElement("a"); brand.className = "ll-brand"; brand.href = "#home"; brand.setAttribute("aria-label", "Little Phrasebook home");
    const mark = document.createElement("span"); mark.className = "ll-brand-mark"; mark.setAttribute("aria-hidden", "true"); mark.textContent = "LP";
    const brandText = document.createElement("span"); brandText.textContent = "Little Phrasebook"; brand.append(mark, brandText);
    brand.addEventListener("click", (event) => { event.preventDefault(); navigation.go("home"); });
    const device = document.createElement("span"); device.className = "ll-device-note"; device.textContent = "Offline practice · saved on this device";
    header.append(brand, device);

    const layout = document.createElement("div"); layout.className = "ll-layout";
    const nav = document.createElement("nav"); nav.className = "ll-nav"; nav.setAttribute("aria-label", "Main navigation");
    const navLabel = document.createElement("p"); navLabel.className = "ll-nav-label"; navLabel.textContent = "Your learning"; nav.append(navLabel);
    primaryRoutes.forEach((item) => {
      const button = document.createElement("button"); button.type = "button"; button.className = "ll-nav-link"; button.textContent = item.label;
      if (item.id === route) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => navigation.go(item.id)); nav.append(button);
    });

    const main = document.createElement("main"); main.className = "ll-main"; main.id = "main-content"; main.tabIndex = -1;
    const card = document.createElement("section"); card.className = "ll-card"; card.setAttribute("aria-labelledby", "home-title");
    const kicker = document.createElement("p"); kicker.className = "ll-kicker"; kicker.textContent = "A small moment, a useful phrase";
    const heading = document.createElement("h1"); heading.className = "ll-page-heading"; heading.id = "home-title"; heading.textContent = "Feel ready to say it.";
    const lead = document.createElement("p"); lead.className = "ll-lede"; lead.textContent = "Choose a language and a travel situation, or tell us what you need. We’ll make the same short lesson either way.";

    const columns = document.createElement("div"); columns.className = "ll-home-grid";
    const formColumn = document.createElement("section"); formColumn.setAttribute("aria-labelledby", "choose-title");
    const chooseTitle = document.createElement("h2"); chooseTitle.className = "ll-section-title"; chooseTitle.id = "choose-title"; chooseTitle.textContent = "Choose a lesson";
    const pickerForm = document.createElement("form");
    const languageField = makeField("lesson-language", "Language");
    const languageSelect = document.createElement("select"); languageSelect.className = "ll-select"; languageSelect.id = "lesson-language"; languageSelect.name = "language";
    catalog.languages().forEach(({ locale, name }) => addOption(languageSelect, locale, name));
    const scenarioField = makeField("lesson-scenario", "Travel situation");
    const scenarioSelect = document.createElement("select"); scenarioSelect.className = "ll-select"; scenarioSelect.id = "lesson-scenario"; scenarioSelect.name = "scenario";
    const refreshScenarios = () => {
      const current = scenarioSelect.value; scenarioSelect.replaceChildren();
      catalog.scenarios(languageSelect.value as Locale).forEach(({ id, name }) => addOption(scenarioSelect, id, name || scenarioLabels[id]));
      if ([...scenarioSelect.options].some((option) => option.value === current)) scenarioSelect.value = current;
    };
    refreshScenarios(); languageSelect.addEventListener("change", refreshScenarios);
    languageField.append(languageSelect); scenarioField.append(scenarioSelect); pickerForm.append(languageField, scenarioField);
    const pickerAction = document.createElement("button"); pickerAction.className = "ll-button"; pickerAction.type = "submit"; pickerAction.textContent = "Start this lesson";
    const pickerActions = document.createElement("div"); pickerActions.className = "ll-actions"; pickerActions.append(pickerAction); pickerForm.append(pickerActions);

    const divider = document.createElement("hr"); divider.className = "ll-divider";
    const requestTitle = document.createElement("h2"); requestTitle.className = "ll-section-title"; requestTitle.textContent = "Or ask in your own words";
    const requestForm = document.createElement("form");
    const requestField = makeField("lesson-request", "What would you like to practice?");
    const requestInput = document.createElement("input"); requestInput.className = "ll-request-input"; requestInput.type = "text"; requestInput.id = "lesson-request"; requestInput.name = "request"; requestInput.autocomplete = "off"; requestInput.placeholder = "For example: café phrases in Spanish"; requestInput.setAttribute("aria-describedby", "request-help request-message");
    requestField.append(requestInput);
    const help = document.createElement("p"); help.className = "ll-helper"; help.id = "request-help"; help.textContent = "You can type or dictate. Text stays here if dictation is unavailable.";
    const requestActions = document.createElement("div"); requestActions.className = "ll-actions";
    const requestSubmit = document.createElement("button"); requestSubmit.className = "ll-button"; requestSubmit.type = "submit"; requestSubmit.textContent = "Make my lesson";
    requestActions.append(requestSubmit);
    const message = document.createElement("p"); message.className = "ll-notice"; message.id = "request-message"; message.setAttribute("role", "status"); message.setAttribute("aria-live", "polite"); message.setAttribute("aria-atomic", "true");
    requestForm.append(requestField, help, requestActions, message);

    const shortcutsSection = document.createElement("section"); shortcutsSection.setAttribute("aria-labelledby", "return-title");
    const returnTitle = document.createElement("h2"); returnTitle.className = "ll-section-title"; returnTitle.id = "return-title"; returnTitle.textContent = "Pick up where you left off";
    const shortcuts = document.createElement("div"); shortcuts.className = "ll-shortcuts";
    const resume = makeShortcut("Resume lesson", "Continue your last language and situation", () => void resumeLast());
    const review = makeShortcut("Review phrases", "Bring back phrases you’ve practiced", () => navigation.go("review"));
    shortcuts.append(resume, review); shortcutsSection.append(returnTitle, shortcuts);
    formColumn.append(chooseTitle, pickerForm, divider, requestTitle, requestForm);
    columns.append(formColumn, shortcutsSection);
    card.append(kicker, heading, lead, columns); main.append(card);

    const footer = document.createElement("footer"); footer.className = "ll-footer"; footer.textContent = "Take a minute. Try a phrase. Come back whenever it suits you.";
    layout.append(nav, main); shell.append(header, layout, footer); root.append(shell);

    let recognition: SpeechRecognitionLike | undefined;
    let recognitionActive = false;
    let disposed = false;
    const goToLesson = async (selection: Selection) => {
      await storage.upsert("preferences", { id: "lastLesson", ...selection });
      navigation.go("lesson");
    };
    const resolveAndStart = async (text: string) => {
      const result = catalog.resolveRequest(text);
      if ("clarification" in result) {
        message.textContent = result.clarification;
        requestInput.focus();
        return;
      }
      message.textContent = "Lesson ready. Opening your phrases.";
      await goToLesson(result);
    };
    pickerForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const locale = languageSelect.value as Locale;
      const scenario = scenarioSelect.value as ScenarioId;
      // Route the picker through the same parser as typed and dictated requests.
      void resolveAndStart(`Teach me ${scenarioLabels[scenario].toLowerCase()} in ${localeNames[locale]}.`);
    });
    requestForm.addEventListener("submit", (event) => { event.preventDefault(); void resolveAndStart(requestInput.value.trim()); });
    const dictate = document.createElement("button"); dictate.type = "button"; dictate.className = "ll-button ll-button-secondary"; dictate.textContent = "Dictate"; dictate.setAttribute("aria-label", "Dictate a lesson request using this device");
    requestActions.append(dictate);
    dictate.addEventListener("click", () => {
      const speechWindow = window as SpeechRecognitionWindow;
      const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
      if (!SpeechRecognition) { message.textContent = "Dictation isn’t available here. Type your request in the field above."; requestInput.focus(); return; }
      try {
        recognition?.abort(); recognition = new SpeechRecognition(); recognition.lang = "en-US"; recognition.interimResults = true; recognition.continuous = false;
        const existing = requestInput.value;
        recognition.onresult = (event) => {
          const dictated = Array.from(event.results).map((result) => result[0]?.transcript ?? "").join(" ").trim();
          if (dictated) requestInput.value = existing ? `${existing} ${dictated}` : dictated;
          message.textContent = dictated ? "Dictation added. Edit the text or make your lesson." : "No words were captured. Your typed request is still here.";
        };
        recognition.onerror = () => { if (!disposed) message.textContent = "Dictation stopped. Your typed request is still here; you can type or try again."; };
        recognition.onend = () => { recognitionActive = false; dictate.textContent = "Dictate"; dictate.setAttribute("aria-pressed", "false"); };
        recognition.start(); recognitionActive = true; dictate.textContent = "Listening…"; dictate.setAttribute("aria-pressed", "true"); message.textContent = "Listening on this device. Your typed text is preserved.";
      } catch { message.textContent = "Dictation couldn’t start. Your typed request is still here."; requestInput.focus(); }
    });

    async function resumeLast() {
      try {
        const last = await storage.get<Selection & { id: string }>("preferences", "lastLesson");
        if (last && last.locale && last.scenario) { navigation.go("lesson"); return; }
        message.textContent = "Choose a lesson first, then Resume will bring you back to it.";
        languageSelect.focus();
      } catch { message.textContent = "Choose a lesson to get started."; languageSelect.focus(); }
    }
    return () => { disposed = true; if (recognitionActive) recognition?.abort(); recognition = undefined; shell.remove(); };
  },
};

function makeField(id: string, labelText: string): HTMLDivElement {
  const field = document.createElement("div"); field.className = "ll-field";
  const label = document.createElement("label"); label.htmlFor = id; label.textContent = labelText; field.append(label);
  return field;
}
function addOption(select: HTMLSelectElement, value: string, text: string): void {
  const option = document.createElement("option"); option.value = value; option.textContent = text; select.append(option);
}
function makeShortcut(title: string, detail: string, activate: () => void): HTMLButtonElement {
  const button = document.createElement("button"); button.type = "button"; button.className = "ll-shortcut";
  const copy = document.createElement("span"); copy.className = "ll-shortcut-copy";
  const heading = document.createElement("strong"); heading.textContent = title;
  const description = document.createElement("span"); description.textContent = detail; copy.append(heading, description);
  const arrow = document.createElement("span"); arrow.className = "ll-shortcut-arrow"; arrow.setAttribute("aria-hidden", "true"); arrow.textContent = "›";
  button.append(copy, arrow); button.addEventListener("click", activate); return button;
}

interface SpeechRecognitionResultLike { readonly 0: { readonly transcript: string }; }
interface SpeechRecognitionEventLike { readonly results: ArrayLike<SpeechRecognitionResultLike>; }
interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start(): void; abort(): void;
}
interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}
