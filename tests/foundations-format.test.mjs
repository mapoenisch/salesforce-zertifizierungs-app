import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { itemPatterns, patternCounts, patternGap, patternsIn } from "../sfz_app/js/questionPatterns.js";
import { computePatternStats } from "../sfz_app/js/learning.js";

// Offizielle Übungsfragen für Foundations: drei Antworten, genau eine richtig (Abgleich vom 02.01.2027).
const load = (name) => JSON.parse(fs.readFileSync(`sfz_app/data/${name}.json`, "utf8"));
const isFoundations = ({ certification }) => certification === "foundations";
const questions = load("questions").filter(isFoundations);
const passages = load("reading-passages").filter(isFoundations);
const all = [
  ...questions.map((q) => ({ ...q, text: q.questionText, hints: q.signalWordAnalysis })),
  ...passages.flatMap((p) => p.questions.map((q) => ({ ...q, hints: p.signalWordAnalysis })))
];
const ids = (list) => list.map(({ id }) => id);
const share = (pattern) => all.filter(({ text }) => pattern.test(text)).length / all.length;

test("Foundations-Fragen haben drei Antworten, genau eine ist richtig", () => {
  assert.deepEqual(ids(all.filter(({ options }) => options.length !== 3)), []);
  assert.deepEqual(ids(all.filter(({ type, options }) => type !== "single-choice" || options.filter((o) => o.correct).length !== 1)), []);
  assert.deepEqual(ids(all.filter(({ options }) => new Set(options.map((o) => o.text)).size !== 3)), []);
});

test("Kein Foundations-Text verlangt mehr als eine Antwort", () => {
  const wrong = all.filter(({ text, questionTextDe, hints }) =>
    /\b(choose|which|what are) (two|three)\b/i.test(text) || /wähle zwei|welche zwei/i.test(questionTextDe) ||
    /multiple-select|mehrfachauswahl|choose two|which two/i.test(hints.join(" ")));
  assert.deepEqual(ids(wrong), []);
});

test("Foundations-Fragen klingen wie die Prüfung: „associate“ und „should“", () => {
  assert.ok(share(/\bassociates?\b/i) >= 1 / 3, `associate: ${Math.round(share(/\bassociates?\b/i) * 100)} %`);
  assert.ok(share(/\bshould\b/i) >= 0.45, `should: ${Math.round(share(/\bshould\b/i) * 100)} %`);
});

const pool = (certification) => [
  ...load("questions").map((content) => ({ contentType: "question", content })),
  ...load("reading-passages").map((content) => ({ contentType: "readingPassage", content }))
].filter(({ content }) => content.certification === certification);

test("„Mehrere Antworten“ übt nur, wer für den Administrator lernt", () => {
  const offered = (certification) => patternsIn(pool(certification)).map(({ id }) => id);
  assert.deepEqual(offered("foundations"), ["negation", "constraint", "best", "plain"]);
  assert.deepEqual(offered("administrator"), ["multi", "negation", "constraint", "best", "plain"]);
});

test("Zeitbedarf und Fortschritt zählen nur Fragearten, die der Lernpfad enthält", () => {
  const items = pool("foundations");
  assert.equal(patternGap(patternCounts(items, () => false)), 24);
  assert.equal(patternGap(patternCounts(pool("administrator"), () => false)), 30);
  assert.deepEqual(computePatternStats([], items).map(({ id }) => id), ["negation", "constraint", "best", "plain"]);
  assert.ok(items.every((item) => !itemPatterns(item).includes("multi")));
});
