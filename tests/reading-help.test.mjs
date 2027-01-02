import assert from "node:assert/strict";
import test from "node:test";
import { askSentence } from "../sfz_app/js/readingHelp.js";

test("die eigentliche Frage wird aus dem Text gelöst", () => {
  assert.equal(askSentence("A manager needs a list. Which report shows it?"), "Which report shows it?");
  assert.equal(askSentence('He asks, "What is an org?" Which answer is correct?'), "Which answer is correct?");
  assert.equal(askSentence("It is slow. Which fixes help? (Choose two.)"), "Which fixes help? (Choose two.)");
  assert.equal(askSentence("Version 2.0 is live. What changed?"), "What changed?");
  assert.equal(askSentence("The team is ready. Select the best tool."), "Select the best tool.");
  assert.equal(askSentence("Which feature supports this?"), "Which feature supports this?");
});
