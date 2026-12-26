import type { CatalogPort, DialogueTurn, Lesson, Locale, Phrase, ScenarioId } from "../core/contracts";

export interface CatalogPhrase extends Phrase { voiceId: string; }
export interface CatalogLesson extends Lesson { title: string; }
export interface TravelCatalog extends CatalogPort {
  getLesson(locale: Locale, scenario: ScenarioId): CatalogLesson;
  getVoiceReading(phraseId: string): string | undefined;
}

type ScenarioContent = { name: string; phrases: Array<[string, string, string]>; partner: string[]; gloss: string[] };
type LocaleContent = Record<ScenarioId, ScenarioContent>;

const scenarioIds: ScenarioId[] = ["greetings", "cafe", "directions", "transport", "shopping", "emergencies"];
const content: Record<Locale, { name: string; scenarios: LocaleContent }> = {
  "es-ES": { name: "Spanish", scenarios: {
    greetings: { name: "Greetings", phrases: [
      ["Hola, ¿qué tal?", "Hello, how are you?", "O-la, keh tal"], ["Me llamo…", "My name is…", "Me ya-mo"], ["Mucho gusto.", "Nice to meet you.", "Mu-cho gus-to"], ["¿Habla inglés?", "Do you speak English?", "A-bla een-gles"], ["No entiendo todavía.", "I don’t understand yet.", "No en-tyen-do to-da-vee-a"], ["Hasta luego.", "See you later.", "As-ta lwe-go"]
    ], partner: ["¡Hola! ¿Cómo te llamas?", "Encantado. ¿De dónde eres?", "¿Necesitas ayuda?", "Que tengas un buen día."], gloss: ["Hello! What’s your name?", "Nice to meet you. Where are you from?", "Do you need help?", "Have a good day."] },
    cafe: { name: "Café", phrases: [
      ["Un café con leche, por favor.", "A coffee with milk, please.", "Oon ka-fe kon le-che, por fa-vor"], ["Quisiera un café, por favor.", "I’d like a coffee, please.", "Kee-sye-ra oon ka-fe, por fa-vor"], ["¿Tiene leche de avena?", "Do you have oat milk?", "Tye-ne le-che de a-ve-na"], ["Para llevar, por favor.", "To go, please.", "Pa-ra ye-var, por fa-vor"], ["¿Me trae la cuenta?", "Could you bring me the bill?", "Me tra-e la kwen-ta"], ["Está muy rico, gracias.", "It’s very good, thank you.", "Es-ta mwee ree-ko, gra-syas"]
    ], partner: ["Buenos días. ¿Qué te apetece?", "¿Lo quieres aquí o para llevar?", "¿Algo más para tomar?", "Son tres euros. ¿Cómo pagas?"], gloss: ["Good morning. What would you like?", "Would you like it here or to go?", "Anything else to drink?", "That’s three euros. How will you pay?"] },
    directions: { name: "Directions", phrases: [
      ["¿Dónde está el centro?", "Where is the town centre?", "Don-de es-ta el sen-tro"], ["¿Voy bien para la estación?", "Am I going the right way for the station?", "Boy byen pa-ra la es-ta-syon"], ["Siga todo recto, por favor.", "Go straight ahead, please.", "See-ga to-do rek-to, por fa-vor"], ["¿Está cerca de aquí?", "Is it near here?", "Es-ta ser-ka de a-kee"], ["¿Puede señalarlo en el mapa?", "Can you point it out on the map?", "Pwe-de se-nya-lar-lo en el ma-pa"], ["Gracias por indicarme.", "Thank you for showing me the way.", "Gra-syas por een-dee-kar-me"]
    ], partner: ["¿Adónde quieres ir?", "La estación queda a diez minutos.", "¿Tienes un mapa?", "Sigue esta calle hasta la plaza."], gloss: ["Where would you like to go?", "The station is ten minutes away.", "Do you have a map?", "Follow this street to the square."] },
    transport: { name: "Transport", phrases: [
      ["Un billete a Toledo, por favor.", "One ticket to Toledo, please.", "Oon bee-ye-te a To-le-do, por fa-vor"], ["¿A qué hora sale el tren?", "What time does the train leave?", "A keh o-ra sa-le el tren"], ["¿Este autobús va al museo?", "Does this bus go to the museum?", "Es-te aw-to-boos ba al moo-se-o"], ["¿Dónde hago transbordo?", "Where do I change?", "Don-de a-go trans-bor-do"], ["¿Está libre este asiento?", "Is this seat free?", "Es-ta lee-bre es-te a-syen-to"], ["Me bajo en la próxima.", "I’m getting off at the next stop.", "Me ba-ho en la prok-see-ma"]
    ], partner: ["¿A qué destino viajas?", "El próximo tren sale a las once.", "¿Tienes billete sencillo o de ida y vuelta?", "El andén está al final del pasillo."], gloss: ["Where are you travelling to?", "The next train leaves at eleven.", "Do you have a single or return ticket?", "The platform is at the end of the hall."] },
    shopping: { name: "Shopping", phrases: [
      ["¿Cuánto cuesta esto?", "How much does this cost?", "Kwan-to kwes-ta es-to"], ["Solo estoy mirando, gracias.", "I’m just looking, thank you.", "So-lo es-toy mee-ran-do, gra-syas"], ["¿Tiene otra talla?", "Do you have another size?", "Tye-ne o-tra ta-ya"], ["¿Puedo probarlo?", "Can I try it on?", "Pwe-do pro-bar-lo"], ["¿Aceptan tarjeta?", "Do you accept cards?", "A-sep-tan tar-he-ta"], ["Me lo llevo, gracias.", "I’ll take it, thank you.", "Me lo ye-bo, gra-syas"]
    ], partner: ["Hola. ¿Buscas algo en particular?", "¿Qué talla necesitas?", "El probador está detrás de la cortina.", "¿Quieres una bolsa?"], gloss: ["Hello. Are you looking for something in particular?", "What size do you need?", "The fitting room is behind the curtain.", "Would you like a bag?"] },
    emergencies: { name: "Emergencies", phrases: [
      ["Necesito ayuda, por favor.", "I need help, please.", "Ne-see-to a-yu-da, por fa-vor"], ["Llame a una ambulancia.", "Call an ambulance.", "Ya-me a oo-na am-boo-lan-sya"], ["¿Dónde está la farmacia?", "Where is the pharmacy?", "Don-de es-ta la far-ma-sya"], ["Me he perdido.", "I’m lost.", "Me e per-dee-do"], ["No me encuentro bien.", "I don’t feel well.", "No me en-kwen-tro byen"], ["Por favor, avise a la policía.", "Please alert the police.", "Por fa-vor, a-bee-se a la po-lee-see-a"]
    ], partner: ["¿Qué ocurre?", "¿Necesitas atención médica?", "Voy a pedir ayuda ahora.", "¿Puedes decirme dónde estás?"], gloss: ["What happened?", "Do you need medical attention?", "I’ll get help now.", "Can you tell me where you are?"] }
  } },
  "fr-FR": { name: "French", scenarios: {
    greetings: { name: "Greetings", phrases: [["Bonjour, comment allez-vous ?", "Hello, how are you?", "Bon-zhoor, ko-mon-ta-lay voo"], ["Je m’appelle…", "My name is…", "Zhuh ma-pel"], ["Ravi de vous rencontrer.", "Nice to meet you.", "Ra-vee duh voo ron-kon-tray"], ["Parlez-vous anglais ?", "Do you speak English?", "Par-lay voo on-glay"], ["Je ne comprends pas encore.", "I don’t understand yet.", "Zhuh nuh kom-pron pa on-kor"], ["À tout à l’heure.", "See you later.", "A too ta-luhr"]], partner: ["Bonjour ! Comment vous appelez-vous ?", "Enchanté. Vous venez d’où ?", "Puis-je vous aider ?", "Bonne journée !"], gloss: ["Hello! What’s your name?", "Pleased to meet you. Where are you from?", "Can I help you?", "Have a good day!"] },
    cafe: { name: "Café", phrases: [["Un café au lait, s’il vous plaît.", "A coffee with milk, please.", "Un ka-fay o lay, seel voo pleh"], ["Je voudrais un café, s’il vous plaît.", "I’d like a coffee, please.", "Zhuh voo-dreh un ka-fay, seel voo pleh"], ["Avez-vous du lait d’avoine ?", "Do you have oat milk?", "A-vay voo dew leh da-vwan"], ["À emporter, s’il vous plaît.", "To go, please.", "A om-por-tay, seel voo pleh"], ["L’addition, s’il vous plaît.", "The bill, please.", "La-dee-syon, seel voo pleh"], ["C’est très bon, merci.", "It’s very good, thank you.", "Say treh bon, mer-see"]], partner: ["Bonjour. Qu’est-ce qui vous ferait plaisir ?", "Sur place ou à emporter ?", "Vous désirez autre chose ?", "Cela fait trois euros. Vous réglez comment ?"], gloss: ["Hello. What would you like?", "For here or to go?", "Would you like anything else?", "That’s three euros. How would you like to pay?"] },
    directions: { name: "Directions", phrases: [["Où se trouve le centre-ville ?", "Where is the town centre?", "Oo suh troov luh son-truh veel"], ["Je vais dans la bonne direction pour la gare ?", "Am I going the right way for the station?", "Zhuh vay don la bon dee-rek-syon poor la gar"], ["Allez tout droit, s’il vous plaît.", "Go straight ahead, please.", "A-lay too drwa, seel voo pleh"], ["C’est près d’ici ?", "Is it near here?", "Say preh dee-see"], ["Pouvez-vous me le montrer sur le plan ?", "Can you show me on the map?", "Poo-vay voo muh luh mon-tray sewr luh plan"], ["Merci de m’avoir indiqué le chemin.", "Thank you for showing me the way.", "Mer-see duh ma-vwar an-dee-kay luh shuh-man"]], partner: ["Où souhaitez-vous aller ?", "La gare est à dix minutes.", "Vous avez un plan ?", "Suivez cette rue jusqu’à la place."], gloss: ["Where would you like to go?", "The station is ten minutes away.", "Do you have a map?", "Follow this street to the square."] },
    transport: { name: "Transport", phrases: [["Un billet pour Lyon, s’il vous plaît.", "One ticket to Lyon, please.", "Un bee-yay poor Lee-on, seel voo pleh"], ["À quelle heure part le train ?", "What time does the train leave?", "A kel uhr par luh tran"], ["Ce bus va au musée ?", "Does this bus go to the museum?", "Suh bew va o mew-zay"], ["Où est-ce que je change ?", "Where do I change?", "Oo es kuh zhuh shonj"], ["Cette place est libre ?", "Is this seat free?", "Set plas ay leebr"], ["Je descends au prochain arrêt.", "I’m getting off at the next stop.", "Zhuh day-son o pro-shan a-ray"]], partner: ["Quelle est votre destination ?", "Le prochain train part à onze heures.", "Vous avez un aller simple ou un aller-retour ?", "Le quai est au bout du couloir."], gloss: ["What is your destination?", "The next train leaves at eleven.", "Do you have a single or return ticket?", "The platform is at the end of the hall."] },
    shopping: { name: "Shopping", phrases: [["Combien coûte cet article ?", "How much does this cost?", "Kom-byan koot set ar-teekl"], ["Je regarde seulement, merci.", "I’m just looking, thank you.", "Zhuh ruh-gard suhl-mon, mer-see"], ["Vous avez une autre taille ?", "Do you have another size?", "Voo za-vay ewn otr tay"], ["Je peux l’essayer ?", "Can I try it on?", "Zhuh puh lay-say-yay"], ["Vous acceptez la carte ?", "Do you accept cards?", "Voo za-ksep-tay la kart"], ["Je le prends, merci.", "I’ll take it, thank you.", "Zhuh luh pron, mer-see"]], partner: ["Bonjour. Vous cherchez quelque chose ?", "Quelle taille vous faut-il ?", "La cabine est derrière le rideau.", "Vous souhaitez un sac ?"], gloss: ["Hello. Are you looking for something?", "What size do you need?", "The fitting room is behind the curtain.", "Would you like a bag?"] },
    emergencies: { name: "Emergencies", phrases: [["J’ai besoin d’aide, s’il vous plaît.", "I need help, please.", "Zhay buh-zwan ded, seel voo pleh"], ["Appelez une ambulance, s’il vous plaît.", "Please call an ambulance.", "A-puh-lay ewn om-bew-lons"], ["Où est la pharmacie ?", "Where is the pharmacy?", "Oo ay la far-ma-see"], ["Je suis perdu.", "I’m lost.", "Zhuh swee pair-dew"], ["Je ne me sens pas bien.", "I don’t feel well.", "Zhuh nuh muh son pa byan"], ["Prévenez la police, s’il vous plaît.", "Please alert the police.", "Pray-vuh-nay la po-lees"]], partner: ["Qu’est-ce qui se passe ?", "Avez-vous besoin d’un médecin ?", "Je vais chercher de l’aide.", "Pouvez-vous me dire où vous êtes ?"], gloss: ["What’s happening?", "Do you need a doctor?", "I’ll get help.", "Can you tell me where you are?"] }
  } },
  "de-DE": { name: "German", scenarios: {
    greetings: { name: "Greetings", phrases: [["Hallo, wie geht es Ihnen?", "Hello, how are you?", "Hal-lo, vee gayt ess ee-nen"], ["Ich heiße…", "My name is…", "Ikh hye-suh"], ["Freut mich, Sie kennenzulernen.", "Nice to meet you.", "Froyt mikh zee ken-en-tsoo-ler-nen"], ["Sprechen Sie Englisch?", "Do you speak English?", "Shpreh-khen zee eng-lish"], ["Ich verstehe noch nicht.", "I don’t understand yet.", "Ikh fer-shtay-uh nokh nikht"], ["Bis später.", "See you later.", "Bis shpay-ter"]], partner: ["Hallo! Wie heißen Sie?", "Freut mich. Woher kommen Sie?", "Kann ich Ihnen helfen?", "Einen schönen Tag noch!"], gloss: ["Hello! What’s your name?", "Nice to meet you. Where are you from?", "Can I help you?", "Have a nice day!"] },
    cafe: { name: "Café", phrases: [["Einen Milchkaffee, bitte.", "A coffee with milk, please.", "Eye-nen milkh-ka-fay, bit-tuh"], ["Ich hätte gern einen Kaffee, bitte.", "I’d like a coffee, please.", "Ikh het-tuh gern eye-nen ka-fay, bit-tuh"], ["Haben Sie Hafermilch?", "Do you have oat milk?", "Ha-ben zee ha-fer-milkh"], ["Zum Mitnehmen, bitte.", "To go, please.", "Tsoom mit-nay-men, bit-tuh"], ["Die Rechnung, bitte.", "The bill, please.", "Dee rekh-noong, bit-tuh"], ["Das schmeckt sehr gut, danke.", "That tastes very good, thank you.", "Das shmekht zayr goot, dan-kuh"]], partner: ["Guten Morgen. Was darf es sein?", "Hier oder zum Mitnehmen?", "Möchten Sie noch etwas?", "Das macht drei Euro. Wie möchten Sie bezahlen?"], gloss: ["Good morning. What can I get you?", "For here or to go?", "Would you like anything else?", "That’s three euros. How would you like to pay?"] },
    directions: { name: "Directions", phrases: [["Wo ist die Innenstadt?", "Where is the town centre?", "Vo ist dee in-nen-shtat"], ["Bin ich auf dem richtigen Weg zum Bahnhof?", "Am I going the right way to the station?", "Bin ikh owf daym rikh-ti-gen vayk tsoom ban-hof"], ["Gehen Sie bitte geradeaus.", "Please go straight ahead.", "Gay-en zee bit-tuh guh-rah-duh-ows"], ["Ist es hier in der Nähe?", "Is it near here?", "Ist ess heer in dayr nay-uh"], ["Können Sie es auf dem Plan zeigen?", "Can you show it on the map?", "Ker-nen zee ess owf daym plan tsy-gen"], ["Danke für den Wegweiser.", "Thank you for showing me the way.", "Dan-kuh fewr dayn vayk-vy-zer"]], partner: ["Wohin möchten Sie gehen?", "Der Bahnhof ist zehn Minuten entfernt.", "Haben Sie einen Stadtplan?", "Gehen Sie diese Straße bis zum Platz."], gloss: ["Where would you like to go?", "The station is ten minutes away.", "Do you have a town map?", "Follow this street to the square."] },
    transport: { name: "Transport", phrases: [["Eine Fahrkarte nach Dresden, bitte.", "One ticket to Dresden, please.", "Eye-nuh far-kar-tuh nakh dres-den, bit-tuh"], ["Wann fährt der Zug ab?", "What time does the train leave?", "Van fayrt dayr tsoog ap"], ["Fährt dieser Bus zum Museum?", "Does this bus go to the museum?", "Fayrt dee-zer boos tsoom moo-zay-oom"], ["Wo muss ich umsteigen?", "Where do I change?", "Vo moos ikh oom-shty-gen"], ["Ist dieser Platz frei?", "Is this seat free?", "Ist dee-zer plats fry"], ["Ich steige an der nächsten Haltestelle aus.", "I’m getting off at the next stop.", "Ikh shty-guh an dayr naykh-sten hal-tuh-shtel-uh ows"]], partner: ["Wohin fahren Sie?", "Der nächste Zug fährt um elf Uhr.", "Haben Sie eine einfache Fahrt oder eine Rückfahrkarte?", "Der Bahnsteig ist am Ende des Gangs."], gloss: ["Where are you travelling?", "The next train leaves at eleven.", "Do you have a single or return ticket?", "The platform is at the end of the hall."] },
    shopping: { name: "Shopping", phrases: [["Was kostet das?", "How much does this cost?", "Vas kos-tet das"], ["Ich sehe mich nur um, danke.", "I’m just looking, thank you.", "Ikh zay-uh mikh noor oom, dan-kuh"], ["Haben Sie das in einer anderen Größe?", "Do you have this in another size?", "Ha-ben zee das in eye-ner an-de-ren grer-suh"], ["Kann ich es anprobieren?", "Can I try it on?", "Kan ikh ess an-pro-bee-ren"], ["Nehmen Sie Karten?", "Do you accept cards?", "Nay-men zee kar-ten"], ["Das nehme ich, danke.", "I’ll take it, thank you.", "Das nay-muh ikh, dan-kuh"]], partner: ["Guten Tag. Suchen Sie etwas Bestimmtes?", "Welche Größe brauchen Sie?", "Die Umkleide ist hinter dem Vorhang.", "Möchten Sie eine Tasche?"], gloss: ["Hello. Are you looking for anything in particular?", "What size do you need?", "The fitting room is behind the curtain.", "Would you like a bag?"] },
    emergencies: { name: "Emergencies", phrases: [["Ich brauche bitte Hilfe.", "I need help, please.", "Ikh brow-khuh bit-tuh hil-fuh"], ["Rufen Sie bitte einen Krankenwagen.", "Please call an ambulance.", "Roo-fen zee bit-tuh eye-nen kran-ken-va-gen"], ["Wo ist die Apotheke?", "Where is the pharmacy?", "Vo ist dee a-po-tay-kuh"], ["Ich habe mich verlaufen.", "I’m lost.", "Ikh hah-buh mikh fer-low-fen"], ["Mir geht es nicht gut.", "I don’t feel well.", "Meer gayt ess nikht goot"], ["Rufen Sie bitte die Polizei.", "Please call the police.", "Roo-fen zee bit-tuh dee po-lee-tsye"]], partner: ["Was ist passiert?", "Brauchen Sie ärztliche Hilfe?", "Ich hole jetzt Hilfe.", "Können Sie mir sagen, wo Sie sind?"], gloss: ["What happened?", "Do you need medical help?", "I’ll get help now.", "Can you tell me where you are?"] }
  } }
};

const localeOrder: Locale[] = ["es-ES", "fr-FR", "de-DE"];
const phrases = new Map<string, CatalogPhrase>();
const readings = new Map<string, string>();
const lessons = new Map<string, CatalogLesson>();
const lessonKey = (locale: Locale, scenario: ScenarioId) => `${locale}:${scenario}`;

for (const locale of localeOrder) for (const scenario of scenarioIds) {
  const section = content[locale].scenarios[scenario];
  const id = `${locale}-${scenario}`;
  const phraseIds = section.phrases.map(([text, meaning, guide], index) => {
    const phraseId = `${locale}-${scenario}-${String(index + 1).padStart(2, "0")}`;
    const voiceId = `voice-${phraseId}`;
    const phrase: CatalogPhrase = { id: phraseId, locale, text, meaning, guide, voiceId };
    phrases.set(phraseId, phrase);
    readings.set(voiceId, text);
    return phraseId;
  });
  const turns: DialogueTurn[] = section.partner.map((partnerLine, i) => ({
    partnerLine, meaning: section.gloss[i],
    hint: `Try: “${phrases.get(phraseIds[i])!.text}”`,
    allowedReplyIds: [phraseIds[i], phraseIds[(i + 1) % phraseIds.length]]
  }));
  lessons.set(lessonKey(locale, scenario), { id, locale, scenario, title: section.name, phraseIds, turns });
}

const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const languageTerms: Record<Locale, string[]> = {
  "es-ES": ["spanish", "espanol", "castilian", "spain"],
  "fr-FR": ["french", "francais", "francese", "france"],
  "de-DE": ["german", "deutsch", "allemand", "germany"]
};
const scenarioTerms: Record<ScenarioId, string[]> = {
  greetings: ["greeting", "greetings", "hello", "introductions", "meet people", "say hi"],
  cafe: ["cafe", "coffee", "espresso", "cappuccino", "latte", "order a drink", "order coffee", "ordering coffee", "restaurant"],
  directions: ["direction", "directions", "way", "navigate", "find a place", "ask where", "map"],
  transport: ["transport", "transportation", "train", "bus", "ticket", "station", "transit", "travel"],
  shopping: ["shop", "shopping", "store", "buy", "buying", "purchase", "clothes"],
  emergencies: ["emergency", "emergencies", "help", "sick", "doctor", "pharmacy", "police", "urgent"]
};

export const catalog: TravelCatalog = {
  languages: () => localeOrder.map(locale => ({ locale, name: content[locale].name })),
  scenarios: locale => scenarioIds.map(id => ({ id, name: content[locale].scenarios[id].name })),
  resolveRequest(input) {
    const query = normalize(input);
    const foundLanguages = localeOrder.filter(locale => languageTerms[locale].some(term => query.includes(normalize(term))));
    const foundScenarios = scenarioIds.filter(id => scenarioTerms[id].some(term => query.includes(normalize(term))));
    if (foundLanguages.length !== 1 || foundScenarios.length !== 1) {
      const needs: string[] = [];
      if (foundLanguages.length === 0) needs.push("a language (Spanish, French, or German)");
      else if (foundLanguages.length > 1) needs.push("one language (Spanish, French, or German)");
      if (foundScenarios.length === 0) needs.push("a travel situation (greetings, café, directions, transport, shopping, or emergencies)");
      else if (foundScenarios.length > 1) needs.push("one travel situation (greetings, café, directions, transport, shopping, or emergencies)");
      return { clarification: `Which ${needs.join(" and ")}?` };
    }
    return { locale: foundLanguages[0], scenario: foundScenarios[0] };
  },
  getLesson(locale, scenario) { return lessons.get(lessonKey(locale, scenario))!; },
  getPhrase(id) { return phrases.get(id); },
  getPhrases(ids) { return ids.flatMap(id => { const phrase = phrases.get(id); return phrase ? [phrase] : []; }); },
  getVoiceReading(phraseId) { const phrase = phrases.get(phraseId); return phrase ? readings.get(phrase.voiceId) : undefined; }
};

export function allLessons(): readonly CatalogLesson[] { return [...lessons.values()]; }
export function allPhrases(): readonly CatalogPhrase[] { return [...phrases.values()]; }
export function allVoiceReadings(): ReadonlyMap<string, string> { return readings; }
