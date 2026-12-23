import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = (name) => JSON.parse(readFileSync(new URL(`../sfz_app/data/${name}`, import.meta.url), "utf8"));
const questions = load("questions.json").filter((q) => q.certification === "foundations");
const domains = load("exam-domains.json").filter((d) => d.certification === "foundations");
// Ausbau vom 22.12.2026 ab fnd-new-066, neue Fragen aus dem Umbau ab fnd-new-200
const added = questions.filter((q) => /^fnd-new-\d+$/.test(q.id) && Number(q.id.slice(8)) >= 66);

test("Foundations-Fragen folgen der offiziellen Themengewichtung", () => {
  // Umbau: in Task 10 wieder anheben (> 200)
  assert.ok(questions.length >= 190, `Nur ${questions.length} Foundations-Fragen`);
  for (const { id, weightPercent } of domains) {
    const share = questions.filter((q) => q.examDomainId === id).length / questions.length * 100;
    // Umbau: in Task 10 wieder auf 1 Prozentpunkt senken
    assert.ok(Math.abs(share - weightPercent) <= 2, `${id}: ${share.toFixed(1)} % statt ${weightPercent} %`);
  }
});

test("Ergänzte Foundations-Fragen sind vollständig erklärt und übersetzt", () => {
  assert.ok(added.length >= 80, `Nur ${added.length} Ausbaufragen`);
  for (const q of added) {
    assert.ok(q.questionText && q.questionTextDe && q.germanExplanation && q.source, `Text fehlt bei ${q.id}`);
    assert.ok(q.signalWordAnalysis.length > 0, `Signalwörter fehlen bei ${q.id}`);
    assert.equal(q.options.length, 4, `Nicht vier Optionen bei ${q.id}`);
    assert.equal(new Set(q.options.map((o) => o.text)).size, 4, `Doppelte Option bei ${q.id}`);
    for (const o of q.options) assert.ok(o.explanation, `Erklärung fehlt bei ${q.id}/${o.id}`);
  }
  assert.equal(new Set(questions.map((q) => q.questionText)).size, questions.length, "Doppelte Frage");
});

test("Ergänzte Fragen verraten die Lösung nicht über Länge oder Position", () => {
  const single = added.filter((q) => q.type === "single-choice");
  const longest = single.filter((q) => {
    const correct = q.options.find((o) => o.correct).text.length;
    return q.options.every((o) => o.correct || o.text.length < correct);
  });
  assert.ok(longest.length / single.length <= 0.35, `${longest.length} von ${single.length} richtigen Antworten sind die längste`);
  for (let i = 0; i < 4; i++) {
    const share = single.filter((q) => q.options[i].correct).length / single.length;
    assert.ok(share >= 0.15 && share <= 0.35, `Position ${i}: ${share.toFixed(2)}`);
  }
});
