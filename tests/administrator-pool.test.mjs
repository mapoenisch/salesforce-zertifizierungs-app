import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = (name) => JSON.parse(readFileSync(new URL(`../sfz_app/data/${name}`, import.meta.url), "utf8"));
const admin = (name) => load(name).filter((entry) => entry.certification === "administrator");
const questions = admin("questions.json");
const domains = admin("exam-domains.json");
// Neue Fragen aus dem Umbau: q-adm-201 bis q-adm-268
const added = questions.filter((q) => {
  const number = Number(/^q-adm-(\d+)$/.exec(q.id)?.[1]);
  return number >= 201 && number <= 268;
});

test("Administrator-Inhalte erreichen die Mindestmengen", () => {
  const minimum = [
    ["questions.json", 244],
    ["reading-passages.json", 68],
    ["vocabulary.json", 156],
    ["definitions.json", 68],
    ["practice-tasks.json", 22],
  ];
  for (const [file, count] of minimum) {
    const length = admin(file).length;
    assert.ok(length >= count, `${file}: nur ${length} statt mindestens ${count}`);
  }
});

test("Administrator-Fragen folgen der offiziellen Themengewichtung", () => {
  for (const { id, weightPercent } of domains) {
    const share = questions.filter((q) => q.examDomainId === id).length / questions.length * 100;
    assert.ok(Math.abs(share - weightPercent) <= 1, `${id}: ${share.toFixed(1)} % statt ${weightPercent} %`);
  }
});

test("Ergänzte Administrator-Fragen sind vollständig erklärt, übersetzt und belegt", () => {
  assert.ok(added.length >= 68, `Nur ${added.length} Ausbaufragen`);
  for (const q of added) {
    assert.ok(q.questionText && q.questionTextDe && q.germanExplanation && q.source, `Text fehlt bei ${q.id}`);
    assert.ok(q.evidence?.url, `Beleg fehlt bei ${q.id}`);
    assert.ok(q.topicKey, `topicKey fehlt bei ${q.id}`);
    assert.ok(q.signalWordAnalysis.length > 0, `Signalwörter fehlen bei ${q.id}`);
    assert.equal(q.options.length, 4, `Nicht vier Optionen bei ${q.id}`);
    assert.equal(new Set(q.options.map((o) => o.text)).size, 4, `Doppelte Option bei ${q.id}`);
    for (const o of q.options) assert.ok(o.explanation, `Erklärung fehlt bei ${q.id}/${o.id}`);
  }
  assert.equal(new Set(questions.map((q) => q.questionText)).size, questions.length, "Doppelte Frage");
});

test("Ergänzte Administrator-Fragen verraten die Lösung nicht über Länge oder Position", () => {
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
