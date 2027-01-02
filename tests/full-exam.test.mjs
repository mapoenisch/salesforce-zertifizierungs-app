import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  MAX_PER_TOPIC,
  MINI_EXAM_COUNT,
  examConfig,
  examPassed,
  fullExamPool,
  gradeExamEntries,
  newQuestionsText,
  openContentIds,
  restoreExamEntries,
  scoredResults,
  selectExamEntries,
  summarizeExamDomains,
  summarizeNewQuestions
} from "../sfz_app/js/examSession.js";
import { knownContentIds } from "../sfz_app/js/learning.js";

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

test("fehlender oder unbekannter Prüfungstyp ist ein Tempotraining", () => {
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

/** Höchste Häufigkeit eines Werts; Einträge ohne Wert zählen nicht mit. */
const maxRepeat = (values) => {
  const counts = new Map();
  for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) || 0) + 1);
  return Math.max(0, ...counts.values());
};
const passageIds = (selection) => selection
  .filter(({ item }) => item.contentType === "readingPassage")
  .map(({ item }) => item.content.id);

for (const certification of ["foundations", "administrator"]) {
  test(`Vollprüfung ${certification} wiederholt keinen Lesetext und begrenzt Unterthemen (500 Ziehungen)`, () => {
    const { count, unscored } = examConfig(certification, exams);
    const pool = fullExamPool(items, certification);
    for (let run = 0; run < 500; run++) {
      const selection = selectExamEntries(pool, domains, count, unscored);
      assert.equal(selection.length, count + unscored);
      assert.equal(new Set(selection.map(({ key }) => key)).size, count + unscored);
      assert.ok(maxRepeat(passageIds(selection)) <= 1, "Lesetext mehrfach");
      const topics = selection.map(({ item }) => item.content.topicKey);
      assert.ok(maxRepeat(topics) <= MAX_PER_TOPIC, "Unterthema zu oft");
      const scored = selection.filter((entry) => entry.scored !== false);
      assert.equal(scored.length, count);
      for (const [id, domain] of domains) {
        if (domain.certification !== certification) continue;
        const actual = scored.filter(({ item }) => item.content.examDomainId === id).length;
        assert.ok(Math.abs(actual - count * domain.weightPercent / 100) < 1, `${id}: ${actual} gewertete Fragen`);
      }
    }
  });
}

test("reicht der Pool nur mit Wiederholungen, bleibt die Fragenzahl voll", () => {
  const passage = {
    contentType: "readingPassage",
    content: {
      id: "rp", examDomainId: "thema", topicKey: "gleich",
      questions: [0, 1, 2].map((n) => ({ id: `q${n}`, options: [{ id: "x", correct: true }] }))
    }
  };
  assert.equal(selectExamEntries([passage], domains, 3).length, 3);
  const five = (topicKey) => [1, 2, 3, 4, 5].map((n) => {
    const item = question(String(n));
    return { ...item, content: { ...item.content, topicKey } };
  });
  assert.equal(selectExamEntries(five("gleich"), domains, 5).length, 5);
  assert.equal(selectExamEntries(five(undefined), domains, 5).length, 5);
});

test("Lesetext und Unterthema werden gemieden, solange die Domain Alternativen hat", () => {
  const passage = {
    contentType: "readingPassage",
    content: {
      id: "rp", examDomainId: "a",
      questions: [0, 1, 2].map((n) => ({ id: `q${n}`, options: [{ id: "x", correct: true }] }))
    }
  };
  const topical = (id, domain, topicKey) => {
    const item = question(id, domain);
    return { ...item, content: { ...item.content, topicKey } };
  };
  const pool = [
    passage,
    ...["1", "2"].map((id) => question(id, "a")),
    ...["3", "4", "5"].map((id) => topical(id, "a", "gleich")),
    ...["6", "7", "8"].map((id) => topical(id, "b", "gleich")),
    ...["9", "10", "11"].map((id) => question(id, "b"))
  ];
  const weights = new Map([["a", { weightPercent: 50 }], ["b", { weightPercent: 50 }]]);
  for (let run = 0; run < 500; run++) {
    const selection = selectExamEntries(pool, weights, 4, 2);
    assert.ok(maxRepeat(passageIds(selection)) <= 1);
    assert.ok(maxRepeat(selection.map(({ item }) => item.content.topicKey)) <= MAX_PER_TOPIC);
  }
});

for (const certification of ["foundations", "administrator"]) {
  test(`Vollprüfung ${certification} zieht ungesehene Fragen zuerst (100 Ziehungen)`, () => {
    const { count, unscored } = examConfig(certification, exams);
    const pool = fullExamPool(items, certification);
    for (let round = 0; round < 100; round += 1) {
      // Jede dritte Aufgabe ist bekannt, jedes Mal eine andere.
      const knownIds = new Set(pool.filter((_, index) => (index + round) % 3 === 0).map(({ content }) => content.id));
      const selection = selectExamEntries(pool, domains, count, unscored, knownIds);
      assert.equal(selection.length, count + unscored);
      assert.equal(selection.filter(({ known }) => known !== false).length, 0);
    }
    const allKnown = selectExamEntries(pool, domains, count, unscored, new Set(pool.map(({ content }) => content.id)));
    assert.equal(allKnown.length, count + unscored);
    assert.ok(allKnown.every(({ known }) => known === true));
  });
}

test("ohne Angabe zu bekannten Fragen bleibt die Auswahl zufällig und ohne Kennzeichen", () => {
  assert.ok(selectExamEntries([question("1"), question("2")], new Map(), 2).every((entry) => !("known" in entry)));
});

test("bekannt ist auch ein Lesetext, der nur teilweise beantwortet wurde", () => {
  const known = knownContentIds([{ contentId: "text", partial: true }, { contentId: "frage" }], new Map([["vokabel", {}]]));
  assert.deepEqual([...known].sort(), ["frage", "text", "vokabel"]);
});

test("bekannt ist auch eine offen gelassene Prüfungsfrage, weil die Auswertung ihre Lösung zeigt", () => {
  const graded = gradeExamEntries([question("1"), question("2")].map((item) => ({ item, key: item.content.id, q: item.content })), new Map([["1", new Set(["a"])]]));
  assert.deepEqual(openContentIds(graded), ["2"]);
  const results = [{ openIds: ["2"] }, {}, { openIds: "defekt" }];
  assert.deepEqual([...knownContentIds([], new Map(), results)], ["2"]);
});

test("ein Entwurf merkt sich bekannte Fragen, Entwürfe aus v2.1 machen keine Angabe", () => {
  const pool = [question("1"), question("2")];
  const known = (saved) => restoreExamEntries({ examKeys: ["1", "2"], ...saved }, pool).entries.map((entry) => entry.known);
  assert.deepEqual(known({ knownKeys: ["2"] }), [false, true]);
  assert.deepEqual(known({ knownKeys: [] }), [false, false]);
  assert.deepEqual(known({}), [undefined, undefined]);
  assert.deepEqual(known({ knownKeys: "defekt" }), [undefined, undefined]);
});

test("Auswertung trennt neue und bekannte gewertete Fragen", () => {
  const entry = (known, correct, scored = true) => ({ known, correct, scored, selected: new Set(["a"]) });
  assert.deepEqual(summarizeNewQuestions([entry(true, true), entry(false, true), entry(false, false), entry(false, true, false)]),
    { known: 1, total: 3, newCorrect: 1, newTotal: 2 });
  assert.equal(summarizeNewQuestions([entry(undefined, true), entry(undefined, false)]), null);
  const { entries } = restoreExamEntries({ examKeys: ["1"], knownKeys: ["1"] }, [question("1")]);
  assert.equal(summarizeNewQuestions(gradeExamEntries(entries, new Map())).known, 1);
});

test("Text zu neuen und bekannten Fragen", () => {
  const text = (known, newCorrect, newTotal) => newQuestionsText({ known, total: known + newTotal, newCorrect, newTotal });
  assert.equal(text(6, 25, 34), "6 von 40 gewerteten Fragen kanntest du schon. Von den 34 neuen hast du 25 richtig (74 %).");
  assert.equal(text(0, 25, 40), "Alle 40 gewerteten Fragen waren neu für dich.");
  assert.equal(text(40, 0, 0), "Alle 40 gewerteten Fragen kanntest du schon. Das Ergebnis misst deshalb auch dein Gedächtnis.");
  assert.equal(text(39, 1, 1), "39 von 40 gewerteten Fragen kanntest du schon. Die eine neue hast du richtig.");
  assert.equal(text(39, 0, 1), "39 von 40 gewerteten Fragen kanntest du schon. Die eine neue hast du nicht richtig.");
  assert.equal(newQuestionsText(null), "");
});
