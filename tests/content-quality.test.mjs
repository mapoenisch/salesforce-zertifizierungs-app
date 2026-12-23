import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { validateContent } from "../sfz_app/js/contentLoader.js";

const FILES = ["questions", "definitions", "vocabulary", "reading-passages", "practice-tasks"];
const read = (path) => JSON.parse(fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const catalog = Object.fromEntries(FILES.map((file) => [file, read(`sfz_app/data/${file}.json`)]));
const parked = Object.fromEntries(FILES.map((file) => [file, read(`content-parked/${file}.json`)]));
const catalogItems = Object.values(catalog).flat();
const parkedItems = Object.values(parked).flat();

const OFFICIAL_HOST = /^(?:[a-z0-9-]+\.)*salesforce\.com$/;
const isoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

test("Kein Eintrag steht gleichzeitig im Katalog und in content-parked", () => {
  const ids = new Set(catalogItems.map(({ id }) => id));
  assert.deepEqual(parkedItems.filter(({ id }) => ids.has(id)).map(({ id }) => id), []);
  assert.equal(new Set(parkedItems.map(({ id }) => id)).size, parkedItems.length, "Doppelte ID in content-parked");
});

test("Nur herausgenommene Einträge tragen einen Prüfstatus", () => {
  assert.deepEqual(catalogItems.filter((item) => "reviewStatus" in item).map(({ id }) => id), []);
  const invalid = parkedItems.filter(({ reviewStatus }) => !["unklar", "korrigieren"].includes(reviewStatus));
  assert.deepEqual(invalid.map(({ id }) => id), []);
});

test("Belege nennen eine offizielle Salesforce-Seite, die Edition und das Prüfdatum", () => {
  const invalid = catalogItems.filter(({ evidence }) => {
    if (evidence === undefined) return false;
    // Trägt eine Seite allein nicht die ganze Lösung, stehen weitere in `furtherUrls`.
    const official = [evidence?.url, ...(evidence?.furtherUrls ?? [])].every((address) => {
      const url = URL.parse(address ?? "");
      return url?.protocol === "https:" && OFFICIAL_HOST.test(url.hostname);
    });
    return !(official && evidence.edition?.trim() && isoDate(evidence.checkedAt));
  });
  assert.deepEqual(invalid.map(({ id }) => id), []);
});

test("Themenschlüssel sind einheitlich geschrieben", () => {
  const invalid = catalogItems.filter(({ topicKey }) => topicKey !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topicKey));
  assert.deepEqual(invalid.map(({ id }) => id), []);
});

/** Vollständiger Inhalt als Kopie, damit jeder Test genau einen Fehler einbauen kann. */
const fullContent = () => structuredClone({
  vocabulary: catalog.vocabulary,
  definitions: catalog.definitions,
  readingPassages: catalog["reading-passages"],
  questions: catalog.questions,
  practiceTasks: catalog["practice-tasks"],
  examDomains: read("sfz_app/data/exam-domains.json"),
  weeklyPlan: read("sfz_app/data/weekly-plan.json"),
  exams: read("sfz_app/data/exams.json"),
  manifest: read("sfz_app/data/manifest.json")
});

test("Ladeprüfung akzeptiert den ausgelieferten Katalog", () => {
  const content = fullContent();
  assert.equal(validateContent(content), content);
});

const broken = [
  ["doppelte ID über zwei Dateien", (c) => { c.definitions[0].id = c.questions[0].id; }, /ID \S+ ist doppelt/],
  ["unbekanntes Prüfungsthema", (c) => { c.questions[0].examDomainId = "fnd-gibt-es-nicht"; }, /questions.*fnd-gibt-es-nicht/],
  ["Thema der anderen Zertifizierung", (c) => {
    c.questions[0].examDomainId = c.examDomains.find((d) => d.certification !== c.questions[0].certification).id;
  }, /questions.*Zertifizierung/],
  ["fehlende falsche Definitionen", (c) => { delete c.definitions[0].distractorDefinitions; }, /definitions.*distractorDefinitions/],
  ["leere Antwortliste", (c) => { c.questions[0].options = []; }, /questions.*Antwortoptionen/],
  ["Antwortoption ohne Text", (c) => { delete c.questions[0].options[0].text; }, /questions.*text/],
  ["Frage ohne richtige Antwort", (c) => { c.questions[0].options.forEach((o) => { o.correct = false; }); }, /questions.*richtige Antwort/],
  ["Lesefrage ohne richtige Antwort", (c) => {
    c.readingPassages[0].questions[0].options.forEach((o) => { o.correct = false; });
  }, /readingPassages.*richtige Antwort/],
  ["Vokabellösung fehlt in der Auswahl", (c) => { c.vocabulary[0].correctOption = "Nicht dabei"; }, /vocabulary.*correctOption/],
  ["Vokabelauswahl ist keine Liste", (c) => { c.vocabulary[0].options = { a: "x" }; }, /vocabulary.*Antwortoptionen/],
  ["falsche Definition ohne Text", (c) => { c.definitions[0].distractorDefinitions = [null]; }, /definitions.*falschen Definitionen/],
  ["Vokabelauswahl ohne Text", (c) => { c.vocabulary[0].options.push(null); }, /vocabulary.*Antwortoptionen/],
  ["Lösungsangabe als Text", (c) => { c.questions[0].options[0].correct = "false"; }, /questions.*correct/],
  ["Praxisschritte sind keine Liste", (c) => { c.practiceTasks[0].steps = "Öffne Setup"; }, /practiceTasks.*steps/],
  ["Selbstkontrolle ohne Text", (c) => { c.practiceTasks[0].verificationCriteria = [null]; }, /practiceTasks.*verificationCriteria/],
  ["leere falsche Definitionen", (c) => { c.definitions[0].distractorDefinitions = []; }, /definitions.*falschen Definitionen/],
  ["doppelte Options-ID", (c) => { c.questions[0].options[1].id = c.questions[0].options[0].id; }, /questions.*Options-ID/],
  ["doppelte Teilfragen-ID", (c) => {
    const { questions } = c.readingPassages[0];
    questions.push(structuredClone(questions[0]));
  }, /readingPassages.*Teilfragen-ID/],
  ["zwei richtige Antworten bei Einfachauswahl", (c) => {
    c.questions.find((q) => q.type === "single-choice").options.forEach((o) => { o.correct = true; });
  }, /questions.*genau eine/]
];
for (const [name, damage, message] of broken) {
  test(`Ladeprüfung meldet: ${name}`, () => {
    const content = fullContent();
    damage(content);
    assert.throws(() => validateContent(content), message);
  });
}
