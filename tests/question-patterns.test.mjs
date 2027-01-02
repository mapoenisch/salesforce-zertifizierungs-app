import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { filterPool } from "../sfz_app/js/quizPools.js";
import { PATTERNS, itemPatterns, patternCounts, patternGap, patternOf } from "../sfz_app/js/questionPatterns.js";

const load = async (name) => JSON.parse(await readFile(new URL(`../sfz_app/data/${name}.json`, import.meta.url), "utf8"));
const one = (text, type = "single-choice") => patternOf({ type, text });
const question = (id, questionText, type = "single-choice") => ({ contentType: "question", content: { id, type, questionText } });

test("Fragearten werden am Text erkannt", () => {
  assert.equal(one("Which two features should they use?", "multiple-select"), "multi");
  assert.equal(one("Which report shows Accounts that don’t have Cases?"), "negation");
  assert.equal(one("The admin must not use code. What should they do?"), "negation");
  assert.equal(one("They need this without code. What should they use?"), "constraint");
  assert.equal(one("Which tool is most appropriate?"), "best");
  assert.equal(one("What does the consultant recommend?"), "best");
  assert.equal(one("The report won't load. What should they check?"), "negation");
  assert.equal(one("They add a read-only field. What should they use?"), "plain");
  assert.equal(one("Which feature supports this?"), "plain");
  assert.equal(one("Where can they add a note?"), "plain");
  assert.equal(patternOf({ type: "single-choice", scenario: "Users cannot log in.", text: "What is the cause?" }), "negation");
});

test("Lesetexte haben eine Art je Frage, Vokabeln und Definitionen keine", () => {
  const passage = {
    contentType: "readingPassage",
    content: {
      id: "r", scenario: "A team tracks visits.",
      questions: [{ type: "single-choice", text: "Which tool fits best?" }, { type: "multiple-select", text: "Which two apply?" }]
    }
  };
  assert.deepEqual(itemPatterns(passage), ["best", "multi"]);
  assert.deepEqual(itemPatterns({ contentType: "vocabulary", content: { id: "v" } }), []);
  assert.deepEqual(itemPatterns({ contentType: "definition", content: { id: "d" } }), []);
});

test("Zählung und offene Aufgaben bis zum Ziel je Frageart", () => {
  const items = [question("a", "Which feature supports this?"), question("b", "Which tool is best?"), question("c", "Which tool is best?")];
  const counts = patternCounts(items, (id) => id !== "c");
  assert.deepEqual([...counts], [["best", 1], ["plain", 1]]);
  assert.equal(patternGap(patternCounts(items, () => false)), 12);
  assert.equal(patternGap(counts), 10);
  assert.equal(patternGap(new Map(PATTERNS.map(({ id }) => [id, 9]))), 0);
});

test("jede Frageart kommt je Zertifizierung mindestens zehnmal vor", async () => {
  const items = [
    ...(await load("questions")).map((content) => ({ contentType: "question", content })),
    ...(await load("reading-passages")).map((content) => ({ contentType: "readingPassage", content }))
  ];
  for (const certification of ["foundations", "administrator"]) {
    const counts = patternCounts(items.filter(({ content }) => content.certification === certification), () => true);
    for (const { id, label, tip } of PATTERNS) {
      if (certification === "foundations" && id === "multi") continue;
      assert.ok(counts.get(id) >= 10, `${certification}: ${label} nur ${counts.get(id)}-mal`);
      assert.ok(label && tip);
    }
  }
  assert.equal(PATTERNS.length, 5);
});

test("Üben lässt sich nach Frageart filtern", () => {
  const items = [question("a", "Which two apply?", "multiple-select"), question("b", "Which tool is best?"), { contentType: "vocabulary", content: { id: "v" } }];
  const filters = { certification: "both", examDomainId: "all", cefr: "both", format: "all", difficulty: "all", errorStatus: "all" };
  const ids = (extra) => filterPool(items, { ...filters, ...extra }, new Map()).map(({ content }) => content.id);
  assert.deepEqual(ids({ pattern: "multi" }), ["a"]);
  assert.deepEqual(ids({ pattern: "all" }), ["a", "b", "v"]);
  assert.deepEqual(ids({}), ["a", "b", "v"]);
});
