import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { changedSinceAnswer, computePatternStats, computePerformance, keyChangesOf, summarizeActivity } from "../sfz_app/js/learning.js";
import { findVariants } from "../sfz_app/js/dailyQueue.js";
import { computeNextProgress } from "../sfz_app/js/sm2.js";
import { estimatePathMinutes } from "../sfz_app/js/weeklyPlan.js";

const now = new Date(2026, 11, 23);
const load = (file) => JSON.parse(fs.readFileSync(new URL(`../sfz_app/data/${file}.json`, import.meta.url), "utf8"));

test("sehr sicher und falsch: morgen wieder und nicht leichter als ein unsicherer Fehler", () => {
  const before = { repetitions: 4, intervalDays: 30, easeFactor: 2.5 };
  const wrong = (confidence, extra) => computeNextProgress(before, { correct: false, confidence, ...extra }, now);
  for (const confidence of [4, 5]) {
    assert.equal(wrong(confidence).nextReviewDate, "2026-12-24");
    assert.equal(wrong(confidence).repetitions, 0);
    for (const unsure of [1, 2, 3, undefined]) {
      assert.ok(wrong(confidence).easeFactor <= wrong(unsure).easeFactor, `Sicherheit ${confidence} gegen ${unsure}`);
    }
    // Auch als Sprachfehler markiert kommt die Aufgabe am nächsten Tag wieder.
    assert.equal(wrong(confidence, { languageSlip: true }).nextReviewDate, "2026-12-24");
  }
  assert.equal(wrong(2, { languageSlip: true }).intervalDays, 3);
});

const task = (id, topicKey, contentType = "question") => ({ contentType, content: { id, topicKey, certification: "foundations" } });
const due = (id, topicKey, progress) => ({ ...task(id, topicKey), progress });

test("nach einem sicheren Fehler kommt eine unbekannte Aufgabe zum selben Thema dazu", () => {
  const sure = { lastResult: "incorrect", confidence: 5 };
  const pool = [task("q1", "owd"), task("v1", "owd", "vocabulary"), task("q2", "owd"), task("q3", "owd"), task("q4", "rollen")];
  const ids = (list, practiced = ["q1"]) => findVariants(list, pool, new Set(practiced)).map(({ content }) => content.id);
  assert.deepEqual(ids([due("q1", "owd", sure)]), ["q2"], "genau eine, keine Vokabelkarte");
  assert.deepEqual(ids([due("q1", "owd", sure)], ["q1", "q2"]), ["q3"], "bekannte Aufgaben werden übersprungen");
  assert.deepEqual(ids([due("q1", "owd", { lastResult: "incorrect", confidence: 2 })]), []);
  assert.deepEqual(ids([due("q1", "owd", { lastResult: "correct", confidence: 5 })]), []);
  assert.deepEqual(ids([due("q1", undefined, sure)]), [], "ohne Themenschlüssel keine Zuordnung");
  assert.deepEqual(ids([due("q1", "owd", sure), due("q9", "owd", sure)]), ["q2"], "je Thema nur eine");
});

const event = (contentId, ts, correct, extra = {}) => ({ contentId, ts, correct, examDomainId: "d1", isIntro: false, ...extra });

test("Leistung zählt je Aufgabe den ersten Versuch, nicht jede Wiederholung", () => {
  const activity = [
    event("a", "2026-12-03T10:00:00Z", true),
    event("a", "2026-12-01T10:00:00Z", false, { confidence: 5 }),
    event("b", "2026-12-01T11:00:00Z", true, { confidence: 1 }),
    event("c", "2026-12-02T10:00:00Z", false, { languageSlip: true, confidence: 5 }),
    event("c", "2026-12-04T10:00:00Z", false, { confidence: 3 }),
    event("v", "2026-12-04T10:00:00Z", null, { isIntro: true })
  ];
  const [domain] = computePerformance(activity, new Map([["d1", { name: "Thema" }]]));
  assert.deepEqual(domain, {
    id: "d1", name: "Thema", tasks: 3, firstCorrect: 1, unsureHits: 1,
    errors: { confident: 1, language: 1, other: 1 }, lastReview: "2026-12-04T10:00:00Z"
  });
});

test("ohne Wiederholung bleibt das Datum leer, Antworten vor einer Lösungsänderung zählen nicht", () => {
  const activity = [event("a", "2026-12-01T10:00:00Z", false), event("b", "2026-12-01T10:00:00Z", true)];
  const [domain] = computePerformance(activity, new Map(), new Map([["a", "2026-12-23.1"]]));
  assert.equal(domain.tasks, 1);
  assert.equal(domain.firstCorrect, 1);
  assert.equal(domain.lastReview, null);
});

test("Hinweis auf geänderte Lösungen, bis die Aufgabe neu beantwortet ist", () => {
  const items = [
    { contentType: "question", content: { id: "a", keyChangedIn: "2026-12-23.1" } },
    { contentType: "question", content: { id: "b", keyChangedIn: "2026-12-23.1" } },
    { contentType: "question", content: { id: "c" } }
  ];
  const old = [event("a", "2026-12-01T10:00:00Z", true), event("c", "2026-12-01T10:00:00Z", true)];
  const ids = (activity) => changedSinceAnswer(items, activity).map(({ content }) => content.id);
  assert.deepEqual(ids(old), ["a"]);
  assert.deepEqual(ids([...old, event("a", "2026-12-24T10:00:00Z", true, { contentVersion: "2026-12-23.1" })]), []);
});

test("eine einzelne Teilfrage zählt nicht als erster Versuch der ganzen Lesepassage", () => {
  const part = (ts, correct, extra) => event("r", ts, correct, { partial: true, ...extra });
  const [domain] = computePerformance([
    part("2026-12-01T10:00:00Z", true), event("r", "2026-12-02T10:00:00Z", false, { confidence: 3 }),
    part("2026-12-03T10:00:00Z", false, { languageSlip: true })
  ], new Map());
  assert.deepEqual([domain.tasks, domain.firstCorrect, domain.lastReview], [1, 0, null]);
  assert.deepEqual(domain.errors, { confident: 0, language: 1, other: 1 });
});

test("gefestigt zählt nach einer Lösungsänderung nur neue Antworten, bearbeitet bleibt bearbeitet", () => {
  const keyChanges = keyChangesOf([{ content: { id: "a", keyChangedIn: "2026-12-23.1" } }, { content: { id: "b" } }]);
  const twice = (id, days, extra) => days.map((day) => event(id, `2026-12-${day}T10:00:00Z`, true, { confidence: 4, ...extra }));
  const old = [...twice("a", ["01", "03"], { contentVersion: "2026-12-22.4" }), ...twice("b", ["01", "03"])];
  const before = summarizeActivity(old, new Map(), keyChanges);
  assert.deepEqual([...before.consolidated], ["b"]);
  assert.deepEqual([...before.answered], ["a", "b"]);
  const fresh = twice("a", ["24", "26"], { contentVersion: "2026-12-23.1" });
  assert.ok(summarizeActivity([...old, ...fresh], new Map(), keyChanges).consolidated.has("a"));
  assert.ok(!summarizeActivity([...old, fresh[0]], new Map(), keyChanges).consolidated.has("a"), "alte und neue Tage nicht mischen");
});

test("eine Teilantwort hebt den Hinweis auf eine geänderte Lösung nicht auf", () => {
  const items = [{ contentType: "readingPassage", content: { id: "r", keyChangedIn: "2026-12-23.1" } }];
  const activity = [event("r", "2026-12-01T10:00:00Z", true), event("r", "2026-12-24T10:00:00Z", true, { partial: true, contentVersion: "2026-12-23.1" })];
  assert.equal(changedSinceAnswer(items, activity).length, 1);
});

test("Zeitbedarf rechnet Lernplan und Praxisaufgaben je Lernpfad", () => {
  const plan = [
    { certification: "foundations", newVocabTarget: 10, reviewsTarget: 5, readingExercisesTarget: 2 },
    { certification: "administrator", newVocabTarget: 99, reviewsTarget: 0, readingExercisesTarget: 0 }
  ];
  const tasks = [{ certification: "foundations", estimatedMinutes: 20 }, { certification: "administrator", estimatedMinutes: 30 }];
  assert.deepEqual(estimatePathMinutes(plan, tasks, "foundations", ["foundations"]), { plan: 10 + 5 * 2 + 2 * 4, practice: 20 });
  const real = estimatePathMinutes(load("weekly-plan"), load("practice-tasks"), "administrator-full", ["foundations", "administrator"]);
  assert.ok(real.plan > 600 && real.practice > 300);
});

test("Leistung je Frageart zählt erste Versuche, Sprachfehler und geübte Aufgaben", () => {
  const items = [
    { contentType: "question", content: { id: "best", type: "single-choice", questionText: "Which tool is best?" } },
    { contentType: "question", content: { id: "alt", type: "single-choice", questionText: "Which tool is best?" } },
    {
      contentType: "readingPassage",
      content: {
        id: "text", scenario: "A team tracks visits.",
        questions: [{ type: "single-choice", text: "Which feature supports this?" }, { type: "multiple-select", text: "Which two apply?" }]
      }
    }
  ];
  const at = (day) => `2026-12-${day}T10:00:00Z`;
  const stats = computePatternStats([
    { contentId: "best", ts: at(12), correct: true },
    { contentId: "best", ts: at(10), correct: false, languageSlip: true },
    { contentId: "text", ts: at(11), correct: true },
    { contentId: "text", ts: at(10), correct: false, partial: true },
    { contentId: "alt", ts: at(10), correct: true, contentVersion: "2026-12-01.1" },
    { contentId: "unbekannt", ts: at(10), correct: true }
  ], items, new Map([["alt", "2026-12-23.1"]]));
  assert.deepEqual(stats.map(({ id }) => id), ["multi", "negation", "constraint", "best", "plain"]);
  const of = (id) => stats.find((entry) => entry.id === id);
  assert.deepEqual(of("best"), { id: "best", practised: 1, rated: 1, firstCorrect: 0, languageSlips: 1 });
  assert.deepEqual(of("multi"), { id: "multi", practised: 1, rated: 0, firstCorrect: 0, languageSlips: 0 });
  assert.equal(of("plain").practised, 1);
  assert.equal(of("negation").practised, 0);
});
