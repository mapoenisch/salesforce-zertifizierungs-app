import assert from "node:assert/strict";
import test from "node:test";
import { describeQueue } from "../sfz_app/js/dailyQueue.js";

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
