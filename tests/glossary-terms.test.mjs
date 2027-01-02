import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { termsUsedIn } from "../sfz_app/js/glossaryTerms.js";

const load = (file) => JSON.parse(fs.readFileSync(new URL(`../sfz_app/data/${file}.json`, import.meta.url), "utf8"));
const question = (questionText, option = "None") => ({ contentType: "question", content: { questionText, options: [{ text: option }] } });
const find = (terms, ...items) => [...termsUsedIn(terms.map((term) => ({ id: term, term })), items)];

test("Begriffe werden als ganze Wörter gefunden, auch in der Mehrzahl und in Optionen", () => {
  assert.deepEqual(find(["Permission Set"], question("Who assigns permission sets?")), ["Permission Set"]);
  assert.deepEqual(find(["Flow"], question("They used Workflow before.")), []);
  assert.deepEqual(find(["Flow"], question("What should they use?", "A Flow")), ["Flow"]);
  assert.deepEqual(find(["Organization-Wide Default (OWD)"], question("Which organization-wide defaults apply?")), ["Organization-Wide Default (OWD)"]);
});

test("auch Szenario und Fragen eines Lesetextes zählen", () => {
  const passage = {
    contentType: "readingPassage",
    content: { scenario: "A Queue collects cases.", questions: [{ text: "Which Profile fits?", options: [{ text: "A Report Type" }] }] }
  };
  assert.deepEqual(find(["Queue", "Profile", "Report Type", "Role"], passage), ["Queue", "Profile", "Report Type"]);
});

test("echte Foundations-Aufgaben enthalten wichtige Administrator-Begriffe", () => {
  const foundations = ({ certification }) => certification === "foundations";
  const vocabulary = load("vocabulary").filter((entry) => !foundations(entry));
  const used = termsUsedIn(vocabulary, [
    ...load("questions").filter(foundations).map((content) => ({ contentType: "question", content })),
    ...load("reading-passages").filter(foundations).map((content) => ({ contentType: "readingPassage", content }))
  ]);
  const terms = vocabulary.filter(({ id }) => used.has(id)).map(({ term }) => term);
  for (const term of ["Permission Set", "Validation Rule", "Agentforce"]) assert.ok(terms.includes(term), `${term} fehlt`);
  assert.ok(used.size < vocabulary.length, "Nicht jeder Administrator-Begriff kommt vor");
});
