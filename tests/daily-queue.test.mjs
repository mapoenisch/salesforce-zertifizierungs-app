import assert from "node:assert/strict";
import test from "node:test";
import { describeQueue, freshLimits, mixFresh } from "../sfz_app/js/dailyQueue.js";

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
  assert.equal(mixed.length, 11);
  assert.deepEqual(mixed.slice(0, 6).map(({ contentType }) => contentType),
    ["question", "vocabulary", "vocabulary", "readingPassage", "vocabulary", "definition"]);
  for (const entry of mixed) assert.equal(entry.introMode, entry.contentType === "vocabulary");
});

test("innerhalb eines Formats bleibt die Reihenfolge erhalten", () => {
  const ids = mixFresh(pools(10), freshLimits(true)).filter(({ contentType }) => contentType === "vocabulary")
    .map(({ content }) => content.id);
  assert.deepEqual(ids, [0, 1, 2, 3, 4].map((i) => `vocabulary-${i}`));
});

test("ohne neue Vokabeln und Definitionen kommen bis zu sechs Fragen", () => {
  const mixed = mixFresh(pools(10, ["question", "readingPassage"]), freshLimits(false));
  assert.equal(mixed.filter(({ contentType }) => contentType === "question").length, 6);
  assert.equal(mixed.length, 7);
});

test("leere Töpfe beenden die Mischung", () => {
  assert.deepEqual(mixFresh([], freshLimits(true)), []);
  assert.equal(mixFresh([item("question", "q1")], freshLimits(false)).length, 1);
});
