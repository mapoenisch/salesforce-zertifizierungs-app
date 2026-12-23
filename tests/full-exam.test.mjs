import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  MINI_EXAM_COUNT,
  examConfig,
  examPassed,
  fullExamPool,
  gradeExamEntries,
  restoreExamEntries,
  scoredResults,
  selectExamEntries,
  summarizeExamDomains
} from "../sfz_app/js/examSession.js";

const load = (file) => JSON.parse(fs.readFileSync(new URL(`../sfz_app/data/${file}.json`, import.meta.url), "utf8"));
const exams = load("exams");
const domains = new Map(load("exam-domains").map((domain) => [domain.id, domain]));
const items = [
  ...load("vocabulary").map((content) => ({ content, contentType: "vocabulary" })),
  ...load("reading-passages").map((content) => ({ content, contentType: "readingPassage" })),
  ...load("questions").map((content) => ({ content, contentType: "question" }))
];

test("Vollprüfung übernimmt Umfang, Zeit und Bestehensgrenze aus den offiziellen Prüfungsfakten", () => {
  const foundations = examConfig("foundations", exams);
  assert.equal(foundations.count, 40);
  assert.equal(foundations.seconds, 70 * 60);
  assert.equal(foundations.passing, 62);
  assert.equal(foundations.label, "Vollprüfung Foundations");

  const administrator = examConfig("administrator", exams);
  assert.equal(administrator.count, 60);
  assert.equal(administrator.seconds, 105 * 60);
  assert.equal(administrator.passing, 68);
});

test("fehlender oder unbekannter Prüfungstyp bleibt eine Mini-Prüfung", () => {
  for (const type of [undefined, "mini", "unbekannt", "toString"]) {
    const config = examConfig(type, exams);
    assert.equal(config.type, "mini");
    assert.equal(config.count, MINI_EXAM_COUNT);
    assert.equal(config.passing, null);
  }
});

test("Fragenpool der Vollprüfung enthält nur prüfbare Inhalte der gewählten Zertifizierung", () => {
  const pool = fullExamPool(items, "foundations");
  assert.ok(pool.length > 0);
  assert.ok(pool.every(({ content }) => content.certification === "foundations"));
  assert.ok(pool.every(({ contentType }) => contentType !== "vocabulary"));
});

for (const certification of ["foundations", "administrator"]) {
  test(`Vollprüfung ${certification} trifft Fragenzahl und offizielle Themengewichte ohne Dopplung`, () => {
    const { count } = examConfig(certification, exams);
    const selection = selectExamEntries(fullExamPool(items, certification), domains, count);
    assert.equal(selection.length, count);
    assert.equal(new Set(selection.map(({ key }) => key)).size, count);
    for (const [id, domain] of domains) {
      if (domain.certification !== certification) continue;
      const actual = selection.filter(({ item }) => item.content.examDomainId === id).length;
      const target = count * domain.weightPercent / 100;
      assert.ok(Math.abs(actual - target) < 1, `${id}: ${actual} statt rund ${target}`);
    }
  });
}

test("Bestehensgrenze wird nicht durch Aufrunden erreicht", () => {
  assert.equal(examPassed(25, 40, 62), true);
  assert.equal(examPassed(24, 40, 62), false);
  assert.equal(examPassed(41, 60, 68), true);
  // 27 von 40 sind 67,5 % und würden erst durch Aufrunden 68 % erreichen.
  assert.equal(examPassed(27, 40, 68), false);
  assert.equal(examPassed(0, 0, 62), false);
});

test("Themenauswertung zählt offene Fragen mit und stellt das schwächste Thema nach vorn", () => {
  const entry = (id, domain) => ({
    key: id,
    item: { contentType: "question", content: { id, examDomainId: domain } },
    q: { options: [{ id: "x", correct: true }, { id: "y", correct: false }] },
    subIndex: 0,
    subTotal: 1
  });
  const graded = gradeExamEntries(
    [entry("1", "stark"), entry("2", "stark"), entry("3", "schwach"), entry("4", "schwach")],
    new Map([["1", new Set(["x"])], ["2", new Set(["x"])], ["3", new Set(["y"])]])
  );
  assert.deepEqual(summarizeExamDomains(graded), [
    { id: "schwach", correct: 0, total: 2 },
    { id: "stark", correct: 2, total: 2 }
  ]);
});

for (const [certification, total] of [["foundations", 45], ["administrator", 65]]) {
  test(`Vollprüfung ${certification} stellt fünf ungewertete Fragen zusätzlich, ohne Zeit oder Gewichte zu ändern`, () => {
    const { count, unscored, seconds } = examConfig(certification, exams);
    assert.equal(unscored, 5);
    assert.equal(seconds, exams[certification].minutes * 60);
    const selection = selectExamEntries(fullExamPool(items, certification), domains, count, unscored);
    assert.equal(selection.length, total);
    assert.equal(new Set(selection.map(({ key }) => key)).size, total);
    const scored = selection.filter((entry) => entry.scored !== false);
    assert.equal(scored.length, count);
    for (const [id, domain] of domains) {
      if (domain.certification !== certification) continue;
      const actual = scored.filter(({ item }) => item.content.examDomainId === id).length;
      assert.ok(Math.abs(actual - count * domain.weightPercent / 100) < 1, `${id}: ${actual} gewertete Fragen`);
    }
  });
}

test("Tempotraining hat keine ungewerteten Fragen", () => {
  assert.equal(examConfig("mini", exams).unscored, 0);
});

const question = (id, domain = "thema") => ({
  contentType: "question",
  content: { id, examDomainId: domain, options: [{ id: "x", correct: true }, { id: "y", correct: false }] }
});

test("reicht der Vorrat nicht, haben gewertete Fragen Vorrang", () => {
  const selection = selectExamEntries([question("1"), question("2"), question("3")], domains, 2, 5);
  assert.equal(selection.length, 3);
  assert.equal(selection.filter(({ scored }) => scored === false).length, 1);
});

test("ungewertete Fragen zählen weder für das Ergebnis noch für die Themen", () => {
  const entries = [question("1"), question("2"), question("3", "nur-ungewertet")]
    .flatMap((item) => selectExamEntries([item], domains, 1));
  entries[1].scored = false;
  entries[2].scored = false;
  const graded = gradeExamEntries(entries, new Map([["1", new Set(["x"])], ["2", new Set(["y"])]]));
  assert.equal(graded.length, 3);
  assert.deepEqual(scoredResults(graded).map(({ key }) => key), ["1"]);
  assert.deepEqual(summarizeExamDomains(graded), [{ id: "thema", correct: 1, total: 1 }]);
});

test("ein Entwurf merkt sich ungewertete Fragen, ältere Entwürfe bleiben vollständig gewertet", () => {
  const pool = [question("1"), question("2")];
  const flags = (saved) => restoreExamEntries({ examKeys: ["1", "2"], ...saved }, pool).entries.map(({ scored }) => scored !== false);
  assert.deepEqual(flags({ unscoredKeys: ["2"] }), [true, false]);
  assert.deepEqual(flags({}), [true, true]);
  assert.deepEqual(flags({ unscoredKeys: "defekt" }), [true, true]);
});
