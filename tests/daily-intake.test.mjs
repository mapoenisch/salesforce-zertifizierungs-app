// Simuliert 84 Lerntage mit den echten Inhalten: Bleibt der Rückstand klein, kommen Fehler schnell
// zurück, und gibt es trotzdem genug neue Aufgaben im Prüfungsstil?
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildQueue, minutesFor } from "../sfz_app/js/dailyQueue.js";
import { dueForPath } from "../sfz_app/js/learning.js";
import { PATTERN_GOAL, PATTERNS, patternCounts } from "../sfz_app/js/questionPatterns.js";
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

function simulate(t, path, minutes, { days = 84, accuracy = 0.8 } = {}) {
  const random = seededRandom(1);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 4, 10) });
  state.content = content;
  state.settings = { ...state.settings, certificationPath: path, startDate: "2027-01-04", dailySessionMinutesTarget: minutes };
  state.progressByContentId = new Map();
  const openErrors = new Map();
  const errorDelays = [];
  let maxLoad = 0;
  for (let day = 0; day < days; day++) {
    const now = new Date(2027, 0, 4 + day, 10);
    t.mock.timers.setTime(now.getTime());
    maxLoad = Math.max(maxLoad, minutesFor(dueForPath(pathCertifications(path))) / minutes);
    for (const { content: entry, contentType, introMode } of buildQueue()) {
      if (openErrors.has(entry.id)) {
        errorDelays.push(day - openErrors.get(entry.id));
        openErrors.delete(entry.id);
      }
      const existing = state.progressByContentId.get(entry.id) ?? emptyProgress(entry, contentType);
      const correct = random() < accuracy;
      if (!introMode && !correct) openErrors.set(entry.id, day);
      state.progressByContentId.set(entry.id, introMode
        ? introProgress(entry, contentType, now)
        : { ...existing, ...computeNextProgress(existing, { correct, confidence: 3 }, now) });
    }
  }
  t.mock.timers.reset();
  const seen = allLearnableContent().filter(({ content: { id } }) => state.progressByContentId.has(id));
  const medianErrorDelay = errorDelays.sort((a, b) => a - b)[Math.floor(errorDelays.length / 2)];
  return { seen, maxLoad, medianErrorDelay };
}

const ofType = (items, ...types) => items.filter(({ contentType }) => types.includes(contentType));

for (const [path, minutes, accuracy, loadLimit, minExamStyle] of [
  ["foundations", 20, 0.8, 5, 30],
  ["foundations", 30, 0.8, 4, 45],
  ["foundations", 45, 0.8, 2.5, 80],
  ["foundations", 30, 0.65, 5, 30],
  ["administrator", 30, 0.8, 4.5, 40],
  ["administrator-full", 45, 0.8, 4, 50]
]) {
  test(`${path}, ${minutes} Minuten, ${accuracy * 100} % richtig: kleiner Rückstand, Fehler am nächsten Tag`, (t) => {
    const { seen, maxLoad, medianErrorDelay } = simulate(t, path, minutes, { accuracy });
    const vocabulary = ofType(allLearnableContent(), "vocabulary")
      .filter(({ content: { certification } }) => pathCertifications(path).includes(certification));
    assert.ok(maxLoad <= loadLimit, `Rückstand von ${maxLoad.toFixed(1)} Tageseinheiten`);
    assert.equal(medianErrorDelay, 1);
    assert.equal(ofType(seen, "vocabulary").length, vocabulary.length);
    const examStyle = ofType(seen, "question", "readingPassage").length;
    assert.ok(examStyle >= minExamStyle, `nur ${examStyle} Aufgaben im Prüfungsstil`);
    const counts = patternCounts(seen, () => true);
    for (const { id, label } of PATTERNS) assert.ok(counts.get(id) >= PATTERN_GOAL, `${label} nur ${counts.get(id)}-mal`);
  });
}
