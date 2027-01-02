import assert from "node:assert/strict";
import test from "node:test";
import { describeQueue, freshLimits, minutesFor, mixFresh } from "../sfz_app/js/dailyQueue.js";

const item = (contentType, id, term) => ({ contentType, content: { id, term } });

test("Vorschau trennt Wiederholungen von neuen Inhalten und schätzt die Zeit", () => {
  const queue = [
    item("question", "q1"), item("vocabulary", "v-alt", "Lead"),
    item("vocabulary", "v1", "Org"), item("definition", "d1", "Field"), item("readingPassage", "r1"), item("question", "q-neu")
  ];
  assert.deepEqual(describeQueue(queue, new Set(["q1", "v-alt"])), {
    total: 6, minutes: 3 + 1 + 1 + 2 + 4 + 3, repeats: 2, vocabulary: ["Org"], definitions: ["Field"], questions: 1, readings: 1
  });
});

test("leere Einheit ergibt eine leere Vorschau", () => {
  assert.deepEqual(describeQueue([], new Set()), {
    total: 0, minutes: 0, repeats: 0, vocabulary: [], definitions: [], questions: 0, readings: 0
  });
});

const pools = (count, types = ["vocabulary", "definition", "readingPassage", "question"]) =>
  types.flatMap((type) => Array.from({ length: count }, (_, i) => item(type, `${type}-${i}`)));

test("neue Inhalte werden reihum gemischt, damit kein Format die Zeit allein verbraucht", () => {
  const mixed = mixFresh(pools(10), freshLimits(true));
  assert.equal(mixed.length, 10);
  assert.deepEqual(mixed.slice(0, 6).map(({ contentType }) => contentType),
    ["question", "vocabulary", "vocabulary", "readingPassage", "vocabulary", "definition"]);
  for (const entry of mixed) assert.equal(entry.introMode, entry.contentType === "vocabulary");
});

test("innerhalb eines Formats bleibt die Reihenfolge erhalten", () => {
  const ids = mixFresh(pools(10), freshLimits(true)).filter(({ contentType }) => contentType === "vocabulary")
    .map(({ content }) => content.id);
  assert.deepEqual(ids, [0, 1, 2, 3, 4].map((i) => `vocabulary-${i}`));
});

test("ohne neue Vokabeln und Definitionen kommen bis zu vier Fragen", () => {
  const mixed = mixFresh(pools(10, ["question", "readingPassage"]), freshLimits(false));
  assert.equal(mixed.filter(({ contentType }) => contentType === "question").length, 4);
  assert.equal(mixed.length, 5);
});

test("je größer der Rückstand, desto weniger Neues", () => {
  const limits = (load, extra) => freshLimits(true, { newVocabTarget: 21 }, { load, day: 1, ...extra });
  assert.deepEqual(limits(0.65), { question: 2, vocabulary: 5, definition: 2, readingPassage: 1 });
  assert.deepEqual(limits(0.66), { question: 1, vocabulary: 3, definition: 1, readingPassage: 0 });
  assert.deepEqual(limits(1.5, { readingNext: true }), { question: 0, vocabulary: 3, definition: 1, readingPassage: 1 });
  assert.deepEqual(limits(1.51), { question: 0, vocabulary: 3, definition: 0, readingPassage: 0 });
  assert.deepEqual(limits(1.51, { day: 3 }), { question: 1, vocabulary: 3, definition: 0, readingPassage: 0 });
  assert.equal(freshLimits(false, null).question, 4);
  // Verdrängt eine neue Aufgabe den dringendsten Fehler, kommt sie auch bei kleinem Rückstand nur jeden dritten Tag.
  assert.deepEqual(limits(0.5, { crowded: true }), { question: 0, vocabulary: 5, definition: 2, readingPassage: 0 });
  assert.deepEqual(limits(0.5, { crowded: true, day: 3 }), limits(0.5));
  assert.equal(limits(1, { crowded: true }).question, 0);
  assert.equal(freshLimits(true, null, { load: 2, day: 1 }).vocabulary, 1);
});

test("geschätzte Minuten zählen alle Aufgaben zusammen", () => {
  assert.equal(minutesFor([item("question", "q"), item("readingPassage", "r"), item("vocabulary", "v"), item("definition", "d")]), 10);
  assert.equal(minutesFor([]), 0);
});

test("leere Töpfe beenden die Mischung", () => {
  assert.deepEqual(mixFresh([], freshLimits(true)), []);
  assert.equal(mixFresh([item("question", "q1")], freshLimits(false)).length, 1);
});
