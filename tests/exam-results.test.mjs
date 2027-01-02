import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { beforeEach } from "node:test";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key)
};
const results = await import("../sfz_app/js/examResults.js");
const plan = await import("../sfz_app/js/weeklyPlan.js");
const { examScore } = await import("../sfz_app/js/examSession.js");
const { buildBackup, validateBackup, restoreBackup } = await import("../sfz_app/js/exportImport.js");
const weeklyPlan = JSON.parse(await readFile(new URL("../sfz_app/data/weekly-plan.json", import.meta.url), "utf8"));

const KEY = "salesforce-trainer-exam-results";
const entry = (sessionId, extra = {}) => ({
  sessionId, type: "mini", path: "foundations", ts: "2027-01-12T10:00:00.000Z", correct: 7, total: 10, percent: 70, ...extra
});
beforeEach(() => store.clear());

test("Prüfungsergebnis bleibt gespeichert, das neueste steht zuerst", () => {
  results.recordExamResult(entry("a"));
  results.recordExamResult(entry("b", { ts: "2027-01-13T10:00:00.000Z" }));
  assert.deepEqual(results.readExamResults().map(({ sessionId }) => sessionId), ["b", "a"]);
});

test("dieselbe Prüfung zählt nach einer zweiten Auswertung nur einmal", () => {
  results.recordExamResult(entry("a"));
  results.recordExamResult(entry("a", { correct: 8, percent: 80 }));
  assert.deepEqual(results.readExamResults(), [entry("a", { correct: 8, percent: 80 })]);
});

test("beschädigter Speicher ergibt eine leere Liste, beschädigte Einträge fallen weg", () => {
  for (const raw of ["{", "null", "7", '{"a":1}']) {
    store.set(KEY, raw);
    assert.deepEqual(results.readExamResults(), []);
  }
  store.set(KEY, JSON.stringify([entry("ok"), null, entry("x", { percent: 170 }), entry("y", { type: "quiz" }), entry("z", { ts: "gestern" })]));
  assert.deepEqual(results.readExamResults(), [entry("ok")]);
});

test("offen gelassene Fragen stehen im Ergebnis und überstehen die Sicherung", () => {
  const withOpen = entry("a", { openIds: ["q-1"] });
  results.recordExamResult(withOpen);
  const backup = buildBackup({
    progress: [], activity: [], settings: { theme: "light" }, practiceTaskIds: [], examResults: results.readExamResults()
  });
  assert.deepEqual(JSON.parse(JSON.stringify(backup)).examResults, [withOpen]);
});

test("Import führt Ergebnisse zusammen, Löschen entfernt sie", () => {
  results.recordExamResult(entry("a"));
  results.importExamResults([entry("a"), entry("b")]);
  assert.equal(results.readExamResults().length, 2);
  results.clearExamResults();
  assert.deepEqual(results.readExamResults(), []);
});

test("Sicherung nimmt Ergebnisse mit, eine aus v2.0 lässt vorhandene stehen", async () => {
  const settings = { theme: "light" };
  const withResults = JSON.parse(JSON.stringify(buildBackup({
    progress: [], activity: [], settings, practiceTaskIds: [], examResults: [entry("a")]
  })));
  assert.deepEqual(validateBackup(withResults, []).examResults, [entry("a")]);
  const { examResults, ...old } = withResults;
  assert.equal(examResults.length, 1);
  results.recordExamResult(entry("vorhanden"));
  await restoreBackup(validateBackup(old, []));
  assert.deepEqual(results.readExamResults(), [entry("vorhanden")]);
  await restoreBackup(validateBackup(withResults, []));
  assert.equal(results.readExamResults().length, 2);
  for (const broken of [{}, [entry("a", { total: 0 })], ["a"]]) {
    assert.throws(() => validateBackup({ ...withResults, examResults: broken }, []), /Prüfungsergebnisse/);
  }
});

test("Import meldet, wenn die Prüfungsergebnisse keinen Platz finden", async () => {
  const saved = validateBackup(JSON.parse(JSON.stringify(buildBackup({
    progress: [], activity: [], settings: { theme: "light" }, practiceTaskIds: [], examResults: [entry("a")]
  }))), []);
  assert.equal((await restoreBackup(saved)).resultsSaved, true);
  const { setItem } = localStorage;
  localStorage.setItem = (key, value) => {
    if (key === KEY) throw new Error("voll");
    setItem(key, value);
  };
  try {
    const { resultsSaved, settingsSaved } = await restoreBackup(saved);
    assert.deepEqual({ resultsSaved, settingsSaved }, { resultsSaved: false, settingsSaved: true });
  } finally {
    localStorage.setItem = setItem;
  }
});

test("Ergebnis zählt offene gewertete Fragen als nicht richtig, ungewertete gar nicht", () => {
  const graded = (correct, selected, scored = true) => ({ correct, selected: new Set(selected ? ["x"] : []), scored });
  assert.deepEqual(examScore([graded(true, true), graded(false, true), graded(false, false), graded(true, true, false)]),
    { correct: 1, total: 3, percent: 33 });
  assert.deepEqual(examScore([]), { correct: 0, total: 0, percent: 0 });
});

test("Meilensteine haben das im Plan festgelegte Ziel", () => {
  const goals = (path) => weeklyPlan.filter((week) => week.certification === path && week.goal)
    .map(({ week, goal }) => `${week} ${goal.type} ${goal.percent}`);
  assert.deepEqual(goals("foundations"), ["4 practice 70", "6 mini 80", "11 foundations 85"]);
  assert.deepEqual(goals("administrator"), ["4 practice 65", "8 mini 65", "11 mini 75"]);
  assert.deepEqual(goals("administrator-full"), ["4 practice 65", "8 practice 65", "12 mini 75"]);
  assert.deepEqual(plan.getMonthGoal(weeklyPlan, 3, "foundations"), { type: "foundations", percent: 85 });
});

test("gestauchter Plan behält je Woche das letzte Ziel", () => {
  const weeks = plan.fitPlan(weeklyPlan, "foundations", "2027-01-04", "2027-02-08");
  assert.deepEqual(weeks.map(({ goal }) => goal?.type), [undefined, "practice", "mini", undefined, "foundations"]);
  assert.equal(plan.getMonthGoal(weeks, 1, "foundations"), null);
  assert.equal(plan.getMonthGoal(weeks, 2, "foundations").type, "mini");
});

test("Prüfungsziel zeigt das letzte Ergebnis dieses Typs im aktiven Pfad", () => {
  const list = [
    entry("alt", { ts: "2027-01-10T10:00:00.000Z", percent: 90 }), entry("neu"),
    entry("andere-art", { ts: "2027-01-20T10:00:00.000Z", type: "foundations" }),
    entry("anderer-pfad", { ts: "2027-01-20T10:00:00.000Z", path: "administrator-full" })
  ];
  const context = { results: list, activity: [], path: "foundations", since: new Date(2027, 0, 4) };
  assert.equal(results.goalResult({ type: "mini", percent: 80 }, context).percent, 70);
  assert.equal(results.goalResult({ type: "administrator", percent: 80 }, context), null);
});

test("Übungsziel zählt beantwortete Prüfungsfragen des Zeitraums außerhalb von Prüfungen", () => {
  const answer = (correct, extra = {}) => ({ ts: "2027-01-12T10:00:00Z", contentType: "question", mode: "practice", correct, ...extra });
  const context = {
    results: [], path: "foundations", since: new Date(2027, 0, 4),
    activity: [
      answer(true), answer(true, { mode: "daily" }), answer(false),
      answer(false, { mode: "exam" }), answer(false, { ts: "2027-01-01T10:00:00Z" }),
      answer(false, { contentType: "definition" }), answer(null)
    ]
  };
  assert.deepEqual(results.goalResult({ type: "practice", percent: 70 }, context), { percent: 67, answers: 3 });
  assert.equal(results.goalResult({ type: "practice", percent: 70 }, { ...context, activity: [] }), null);
});

test("Kombi-Pfad misst Monat 1 an Foundations- und Monat 2 an Administrator-Fragen", () => {
  assert.deepEqual([1, 2].map((month) => plan.getMonthGoal(weeklyPlan, month, "administrator-full").certification), ["foundations", "administrator"]);
  const first = weeklyPlan.find(({ certification, week }) => certification === "administrator-full" && week === 4);
  assert.match(first.milestone, /mindestens 65 % in Foundations-Übungsfragen/);
  assert.doesNotMatch(first.milestone, /Tempotraining/);
});

test("Administrator-Übungsziel im Kombi-Pfad zählt keine Foundations-Antworten", () => {
  const goal = plan.getMonthGoal(weeklyPlan, 2, "administrator-full");
  const answer = (certification, correct) => ({ ts: "2027-02-10T10:00:00Z", contentType: "question", mode: "practice", certification, correct });
  const context = { results: [], path: "administrator-full", since: new Date(2027, 1, 1) };
  const foundations = [answer("foundations", true), answer("foundations", true)];
  assert.equal(results.goalResult(goal, { ...context, activity: foundations }), null);
  assert.deepEqual(results.goalResult(goal, { ...context, activity: [...foundations, answer("administrator", false)] }), { percent: 0, answers: 1 });
});
