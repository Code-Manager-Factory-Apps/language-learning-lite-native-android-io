import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { catalog, allLessons, allPhrases } from "./catalog.ts";

const root = new URL("../../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("public/voices/manifest.json", root), "utf8"));

test("the authored catalog has 18 six-phrase lessons and 108 complete phrases", () => {
  assert.equal(allLessons().length, 18);
  assert.equal(allPhrases().length, 108);
  assert.equal(new Set(allLessons().map(lesson => lesson.id)).size, 18);
  assert.equal(new Set(allPhrases().map(phrase => phrase.id)).size, 108);
  for (const lesson of allLessons()) {
    assert.equal(lesson.phraseIds.length, 6, lesson.id);
    assert.equal(lesson.turns.length, 4, lesson.id);
    for (const id of lesson.phraseIds) {
      const phrase = catalog.getPhrase(id);
      assert.ok(phrase?.text && phrase.meaning && phrase.guide, `${lesson.id}: incomplete ${id}`);
      assert.ok(catalog.getVoiceReading(id), `${lesson.id}: missing offline reading ${id}`);
    }
    for (const turn of lesson.turns) {
      assert.ok(turn.partnerLine && turn.meaning && turn.hint);
      for (const id of turn.allowedReplyIds) assert.ok(lesson.phraseIds.includes(id), `${lesson.id}: unknown script reply ${id}`);
    }
  }
});

test("every voice reading reference resolves to an original packaged file", async () => {
  assert.equal(manifest.readings.length, 108);
  assert.equal(new Set(manifest.readings.map(reading => reading.id)).size, 108);
  for (const reading of manifest.readings) {
    const phrase = catalog.getPhrase(reading.phraseId);
    assert.equal(phrase?.voiceId, reading.id);
    assert.equal(catalog.getVoiceReading(reading.phraseId), reading.reading);
    assert.match(reading.path, /^\/voices\/voice-[a-z]{2}-[A-Z]{2}-[a-z]+-\d{2}\.txt$/);
    const file = resolve(".", "public", reading.path.slice(1));
    assert.equal((await readFile(file, "utf8")).trim(), reading.reading, reading.id);
  }
});

test("English coffee requests both resolve to Spanish Café", () => {
  for (const request of ["teach me to order coffee in Spanish", "basic Spanish phrases for ordering coffee", "Spanish café phrases", "learn Spanish for a cappuccino"]) {
    assert.deepEqual(catalog.resolveRequest(request), { locale: "es-ES", scenario: "cafe" }, request);
  }
});

test("missing and conflicting choices ask for clarification", () => {
  assert.match(catalog.resolveRequest("teach me travel phrases").clarification, /language/);
  assert.match(catalog.resolveRequest("teach me coffee phrases").clarification, /language/);
  assert.match(catalog.resolveRequest("teach me Spanish").clarification, /travel situation/);
  assert.match(catalog.resolveRequest("Spanish and French for coffee").clarification, /one language/);
});
