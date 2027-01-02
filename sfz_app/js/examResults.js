// examResults.js — Ergebnisse abgegebener Prüfungen. Sie gehören zum Lernstand: Sicherung und Löschen nehmen sie mit.

import { paths } from "./learningScope.js";

const RESULTS_KEY = "salesforce-trainer-exam-results";
const TYPES = ["mini", "foundations", "administrator"];

export function isExamResult(entry) {
  return Boolean(entry) && typeof entry.sessionId === "string" && entry.sessionId !== "" &&
    TYPES.includes(entry.type) && paths.includes(entry.path) &&
    typeof entry.ts === "string" && Number.isFinite(Date.parse(entry.ts)) &&
    Number.isInteger(entry.total) && entry.total > 0 &&
    Number.isInteger(entry.correct) && entry.correct >= 0 && entry.correct <= entry.total &&
    Number.isInteger(entry.percent) && entry.percent >= 0 && entry.percent <= 100;
}

const newestFirst = (a, b) => Date.parse(b.ts) - Date.parse(a.ts);

/** Alle gespeicherten Ergebnisse, das neueste zuerst. */
export function readExamResults() {
  try {
    const saved = JSON.parse(localStorage.getItem(RESULTS_KEY));
    return Array.isArray(saved) ? saved.filter(isExamResult).sort(newestFirst) : [];
  } catch {
    return [];
  }
}

/** Ersetzt ein Ergebnis mit gleicher `sessionId`, statt es doppelt zu zählen. */
export function recordExamResult(entry) {
  return importExamResults([entry]);
}

/** Führt Ergebnisse nach `sessionId` mit den vorhandenen zusammen. */
export function importExamResults(list) {
  const byId = new Map([...readExamResults(), ...list.filter(isExamResult)].map((entry) => [entry.sessionId, entry]));
  try {
    localStorage.setItem(RESULTS_KEY, JSON.stringify([...byId.values()]));
    return true;
  } catch {
    return false;
  }
}

export function clearExamResults() {
  try {
    localStorage.removeItem(RESULTS_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Aktueller Stand zu einem Meilensteinziel oder null ohne Ergebnis. „practice“ misst die Übungsfragen
 * seit `since`, mit `goal.certification` nur die dieser Zertifizierung, sonst zählt das letzte Ergebnis dieser Prüfungsart im Lernpfad.
 */
export function goalResult(goal, { results, activity, path, since }) {
  if (goal.type !== "practice") {
    return results.filter((entry) => entry.type === goal.type && entry.path === path).sort(newestFirst)[0] ?? null;
  }
  const answers = activity.filter(({ contentType, correct, mode, ts, certification }) => contentType === "question" &&
    (!goal.certification || certification === goal.certification) &&
    typeof correct === "boolean" && ["daily", "practice"].includes(mode) && new Date(ts) >= since);
  if (!answers.length) return null;
  return { percent: Math.round(answers.filter(({ correct }) => correct).length / answers.length * 100), answers: answers.length };
}
