import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key)
};
const plan = await import("../sfz_app/js/weeklyPlan.js");
const { activePlan, allLearnableContent, saveSettings, state } = await import("../sfz_app/js/state.js");
const { buildQueue, freshLimits } = await import("../sfz_app/js/dailyQueue.js");
const { validateBackup } = await import("../sfz_app/js/exportImport.js");

const load = async (name) => JSON.parse(await readFile(new URL(`../sfz_app/data/${name}.json`, import.meta.url), "utf8"));
const [vocabulary, definitions, readingPassages, questions, examDomains, weeklyPlan] = await Promise.all(
  ["vocabulary", "definitions", "reading-passages", "questions", "exam-domains", "weekly-plan"].map(load));
const START = "2027-01-04";
const PATHS = ["foundations", "administrator", "administrator-full"];
const weeksOf = (path) => weeklyPlan.filter((week) => week.certification === path);
const sum = (weeks, key) => weeks.reduce((total, week) => total + week[key], 0);
const domainsOf = (weeks) => new Set(weeks.flatMap((week) => week.focusDomains ?? []));

test("fünf Wochen bis zur Prüfung: gleicher Stoff, gleiche Wochenlast bei Wiederholungen", () => {
  const weeks = plan.fitPlan(weeklyPlan, "foundations", START, "2027-02-08");
  assert.deepEqual(weeks.map(({ week }) => week), [1, 2, 3, 4, 5]);
  assert.equal(sum(weeks, "newVocabTarget"), 84);
  // Höchstens ein Lesetext pro Tag: Weniger Wochen bedeuten weniger Lesetexte.
  assert.deepEqual(weeks.map(({ readingExercisesTarget }) => readingExercisesTarget), [11, 3, 0, 0, 0]);
  assert.deepEqual(weeks.map(({ reviewsTarget }) => reviewsTarget), [21, 40, 70, 48, 48]);
  assert.equal(domainsOf(weeks.slice(0, 2)).size, 4);
  assert.match(weeks[0].focus, / \+ Navigation \+ Data Model$/);
  assert.equal(plan.planLength(weeks, "foundations"), 5);
  assert.equal(weeklyPlan[0].newVocabTarget, 21, "Der geladene Plan darf sich nicht ändern");
});

test("Prüfung in drei Tagen ergibt eine Woche mit allen Themen", () => {
  for (const path of PATHS) {
    const weeks = plan.fitPlan(weeklyPlan, path, START, "2027-01-07");
    assert.equal(weeks.length, 1);
    assert.deepEqual(domainsOf(weeks), domainsOf(weeksOf(path)));
  }
});

test("ohne Termin oder mit mindestens zwölf Wochen bleibt der Plan unverändert", () => {
  for (const examDate of [null, undefined, "2027-04-14", "2027-03-29"]) {
    assert.deepEqual(plan.fitPlan(weeklyPlan, "foundations", START, examDate), weeksOf("foundations"));
  }
  assert.equal(plan.fitPlan(weeklyPlan, "foundations", START, "2027-03-28").length, 11);
});

test("jeder Lernpfad behält bei jeder Planlänge seine Vokabeln und lückenlose Wochen", () => {
  for (const path of PATHS) {
    for (let n = 1; n < 12; n++) {
      const exam = new Date(Date.UTC(2027, 0, 4 + n * 7)).toISOString().slice(0, 10);
      const weeks = plan.fitPlan(weeklyPlan, path, START, exam);
      assert.deepEqual(weeks.map(({ week }) => week), Array.from({ length: n }, (_, i) => i + 1));
      assert.equal(sum(weeks, "newVocabTarget"), sum(weeksOf(path), "newVocabTarget"));
      const phases = weeksOf(path).filter(({ week }) => Math.floor((week - 1) * n / 12) === 0).map(({ phase }) => phase);
      assert.equal(weeks[0].phase, phases.includes("foundations") ? "foundations" : "administrator");
    }
  }
});

test("Abschnitte und Meilensteine richten sich nach der Planlänge", () => {
  assert.deepEqual([1, 4, 5, 9, 12, 20].map((week) => plan.getMonthForWeek(week)), [1, 1, 2, 3, 3, 3]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((week) => plan.getMonthForWeek(week, 5)), [1, 2, 2, 3, 3, 3]);
  const weeks = plan.fitPlan(weeklyPlan, "foundations", START, "2027-02-08");
  assert.equal(plan.getMonthMilestone(weeks, 2, "foundations"), "Abschnitt 2: mindestens 80 % im Tempotraining");
  assert.equal(plan.getMonthMilestone(weeklyPlan, 2, "foundations"), "Monat 2: mindestens 80 % im Tempotraining");
  const { target } = plan.computeMilestoneProgress(weeks, [], START, 2, "foundations", ["foundations"]);
  assert.deepEqual(target, { newVocabTarget: 84, reviewsTarget: 131, readingExercisesTarget: 14 });
  assert.equal(plan.periodLabel(1, 5), "Abschnitt 1 von 3");
  assert.equal(plan.periodLabel(1, 12), "Monat 1");
});

test("Planstatus endet mit der letzten Woche des gestauchten Plans", () => {
  const weeks = [1, 2].map((week) => ({ week, certification: "foundations", newVocabTarget: 1, reviewsTarget: 0, readingExercisesTarget: 0 }));
  const activity = Array.from({ length: 2 }, () => ({ ts: "2027-01-05T10:00:00Z", certification: "foundations", contentType: "vocabulary", isNew: true }));
  const status = plan.computePlanStatus(weeks, activity, START, "foundations", ["foundations"], new Date(2027, 0, 20));
  assert.equal(status.status, "completed");
  assert.match(status.label, /2-Wochen-Ziel/);
});

test("Anzeige bis zur Prüfung, am Prüfungstag und danach", () => {
  const on = (day) => plan.examCountdown("2027-02-08", new Date(2027, 1, day, 15));
  assert.deepEqual(on(6), { days: 2, text: "noch 2 Tage bis zur Prüfung" });
  assert.deepEqual(on(7), { days: 1, text: "noch 1 Tag bis zur Prüfung" });
  assert.deepEqual(on(8), { days: 0, text: "Heute ist deine Prüfung" });
  assert.deepEqual(on(9), { days: -1, text: "Dein Prüfungstermin war am 08.02.2027" });
  assert.equal(plan.examCountdown(null), null);
});

test("Zeitbedarf pro Tag folgt Vokabeln, Fragearten und Wiederholungen", () => {
  const needed = (today, open = {}) => plan.dailyMinutesNeeded({
    examDate: "2027-01-11", openVocabulary: 0, openPatternTasks: 0, dueMinutes: 0, today, ...open
  });
  const start = new Date(2027, 0, 4);
  assert.equal(needed(start, { openVocabulary: 84, openPatternTasks: 30 }), 125);
  assert.equal(needed(start, { dueMinutes: 70 }), 25);
  assert.equal(needed(start), 15);
  assert.equal(needed(new Date(2027, 0, 11)), null);
  assert.equal(plan.dailyMinutesNeeded({ examDate: null, openVocabulary: 9, openPatternTasks: 9, dueMinutes: 9 }), null);
});

test("Plan-Status nennt einen großen Wiederholungsrückstand", () => {
  const onTrack = { status: "on-track", label: "Plan-Status: Im Plan (alle Teilziele)", daysBehind: 0 };
  assert.equal(plan.withBacklog(onTrack, 90, 30), onTrack);
  assert.deepEqual(plan.withBacklog(onTrack, 150, 30), {
    status: "backlog", label: "Plan-Status: Im Plan, aber Wiederholungen für 5 Tage offen", daysBehind: 0
  });
  for (const status of ["behind", "start", "completed"]) {
    const other = { status, label: status, daysBehind: 0 };
    assert.equal(plan.withBacklog(other, 900, 30), other);
  }
});

test("Vokabelgrenze steigt mit dem gestauchten Wochenziel", () => {
  assert.equal(freshLimits(true, { newVocabTarget: 63 }).vocabulary, 9);
  assert.equal(freshLimits(true, { newVocabTarget: 21 }).vocabulary, 5);
  assert.equal(freshLimits(true, null).vocabulary, 5);
});

test("Kombi-Pfad: Sind die Foundations-Inhalte bekannt, kommen Administrator-Inhalte nach", (t) => {
  state.content = { vocabulary, definitions, readingPassages, questions, examDomains, weeklyPlan };
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 12, 10) });
  // Bei vier Wochen mischt Woche 2 beide Phasen, bei fünf Wochen ist sie noch reine Foundations-Woche.
  for (const examDate of ["2027-02-01", "2027-02-08"]) {
    state.settings = { ...state.settings, certificationPath: "administrator-full", startDate: START, examDate, dailySessionMinutesTarget: 30 };
    assert.equal(activePlan()[1].phase, "foundations");
    state.progressByContentId = new Map();
    assert.ok(buildQueue().every(({ content }) => content.certification === "foundations"));
    state.progressByContentId = new Map(allLearnableContent().filter(({ content }) => content.certification === "foundations")
      .map(({ content }) => [content.id, { contentId: content.id, nextReviewDate: "2027-12-01" }]));
    const queue = buildQueue();
    assert.ok(queue.length > 0 && queue.every(({ content }) => content.certification === "administrator"));
  }
});

test("Kombi-Pfad: Sind nur die Foundations-Vokabeln bekannt, rücken Administrator-Vokabeln nach", (t) => {
  state.content = { vocabulary, definitions, readingPassages, questions, examDomains, weeklyPlan };
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 12, 10) });
  state.settings = { ...state.settings, certificationPath: "administrator-full", startDate: START, examDate: null, dailySessionMinutesTarget: 45 };
  state.progressByContentId = new Map(vocabulary.filter(({ certification }) => certification === "foundations")
    .map(({ id }) => [id, { contentId: id, nextReviewDate: "2027-12-01" }]));
  const fresh = buildQueue().filter(({ contentType }) => contentType === "vocabulary");
  assert.ok(fresh.length > 0 && fresh.every(({ content }) => content.certification === "administrator"));
});

test("Termin vor dem Startdatum oder ohne gültiges Datum wird abgelehnt", () => {
  assert.equal(plan.examDateError("2027-02-08", START), null);
  assert.equal(plan.examDateError(START, START), null);
  assert.match(plan.examDateError("2027-01-03", START), /Startdatum/);
  for (const value of ["", "2027-02-30", "morgen"]) assert.match(plan.examDateError(value, START), /[Dd]atum/);
});

test("Ein neues Startdatum nach dem Termin entfernt den überholten Termin", () => {
  saveSettings({ startDate: START, examDate: "2027-02-08" });
  assert.equal(state.settings.examDate, "2027-02-08");
  saveSettings({ startDate: "2027-03-01" });
  assert.equal(state.settings.examDate, null);
});

test("Sicherung mit und ohne Termin lässt sich importieren", () => {
  const backup = (settings) => validateBackup({ exportVersion: 1, trainer: "salesforce", learningProgress: [], activityLog: [], settings }, []).settings;
  assert.deepEqual(backup({ startDate: START }), { startDate: START });
  assert.deepEqual(backup({ startDate: START, examDate: null }), { startDate: START, examDate: null });
  assert.deepEqual(backup({ startDate: START, examDate: "2027-02-08" }), { startDate: START, examDate: "2027-02-08" });
  for (const examDate of ["bald", 7, "2027-01-03"]) assert.throws(() => backup({ startDate: START, examDate }), /ungültig/);
});
