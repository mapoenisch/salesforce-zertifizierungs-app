// Simuliert 84 Lerntage mit den echten Inhalten: Kommt in der Tageseinheit jedes Format an?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildQueue } from "../sfz_app/js/dailyQueue.js";
import { computeNextProgress, emptyProgress, introProgress } from "../sfz_app/js/sm2.js";
import { allLearnableContent, pathCertifications, state } from "../sfz_app/js/state.js";

const load = async (name) => JSON.parse(await readFile(new URL(`../sfz_app/data/${name}.json`, import.meta.url), "utf8"));
const [vocabulary, definitions, readingPassages, questions, examDomains, weeklyPlan] = await Promise.all(
  ["vocabulary", "definitions", "reading-passages", "questions", "exam-domains", "weekly-plan"].map(load));
const content = { vocabulary, definitions, readingPassages, questions, examDomains, weeklyPlan };

/** Feste Zufallsfolge (Mulberry32), damit der Test immer dasselbe Ergebnis liefert. */
function seededRandom(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(t, path, minutes, days = 84) {
  const random = seededRandom(1);
  const start = new Date(2027, 0, 4, 10);
  t.mock.timers.enable({ apis: ["Date"], now: start });
  state.content = content;
  state.settings = { ...state.settings, certificationPath: path, startDate: "2027-01-04", dailySessionMinutesTarget: minutes };
  state.progressByContentId = new Map();
  for (let day = 0; day < days; day++) {
    const now = new Date(2027, 0, 4 + day, 10);
    t.mock.timers.setTime(now.getTime());
    for (const { content: entry, contentType, introMode } of buildQueue()) {
      const existing = state.progressByContentId.get(entry.id) ?? emptyProgress(entry, contentType);
      state.progressByContentId.set(entry.id, introMode
        ? introProgress(entry, contentType, now)
        : { ...existing, ...computeNextProgress(existing, { correct: random() < 0.8, confidence: 3 }, now) });
    }
  }
  t.mock.timers.reset();
  return count(path, ({ content: { id } }) => state.progressByContentId.has(id));
}

function count(path, include = () => true) {
  const totals = { question: 0, vocabulary: 0, definition: 0, readingPassage: 0 };
  for (const item of allLearnableContent()) {
    if (pathCertifications(path).includes(item.content.certification) && include(item)) totals[item.contentType] += 1;
  }
  return totals;
}

for (const [minutes, minQuestions] of [[20, 80], [30, 200], [45, 260]]) {
  test(`Foundations mit ${minutes} Minuten: mindestens ${minQuestions} Fragen, alle übrigen Inhalte`, (t) => {
    const { question, ...others } = simulate(t, "foundations", minutes);
    const { question: available, ...expected } = count("foundations");
    assert.equal(available, 260);
    assert.ok(question >= minQuestions, `nur ${question} Fragen`);
    assert.deepEqual(others, expected);
  });
}

for (const path of ["administrator", "administrator-full"]) {
  test(`${path}: neue Prüfungsfragen kommen in der Tageseinheit an`, (t) => {
    const seen = simulate(t, path, 30);
    assert.ok(seen.question >= 80, JSON.stringify(seen));
  });
}
