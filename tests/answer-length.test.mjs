import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Die Antwortlänge darf die Lösung nicht verraten (Zufallstreffer bei vier Optionen: 25 %).
const load = (f) => JSON.parse(fs.readFileSync(`sfz_app/data/${f}`, "utf8"));
const pools = {
  Fragen: load("questions.json"),
  Lesefragen: load("reading-passages.json").flatMap((p) => p.questions.map((q) => ({ ...q, certification: p.certification }))),
  Definitionen: load("definitions.json").map(({ certification, definition, distractorDefinitions }) => ({
    certification,
    options: [definition, ...distractorDefinitions].map((text, i) => ({ text, correct: i === 0 }))
  })),
  Vokabeln: load("vocabulary.json").map(({ certification, options, correctOption }) => ({
    certification,
    options: options.map((text) => ({ text, correct: text === correctOption }))
  }))
};

// Umbau: Eintrag entfernen, sobald Task C3 die Definitionen angeglichen hat.
const OPEN = { Definitionen: "Antwortlängen werden in Task C3 angeglichen" };

// Erwartete Trefferquote, wenn man immer die längste bzw. kürzeste Option wählt.
function hitRate(items, pick) {
  const sum = items.reduce((acc, q) => {
    const target = pick(...q.options.map((o) => o.text.length));
    const top = q.options.filter((o) => o.text.length === target);
    return acc + top.filter((o) => o.correct).length / top.length;
  }, 0);
  return sum / items.length;
}

for (const [name, pool] of Object.entries(pools)) {
  for (const certification of ["foundations", "administrator"]) {
    const items = pool.filter((q) => q.certification === certification && q.options.filter((o) => o.correct).length === 1);
    test(`${name} ${certification}: Antwortlänge verrät die Lösung nicht`, { todo: OPEN[name] }, () => {
      for (const [label, pick] of [["längste", Math.max], ["kürzeste", Math.min]]) {
        const rate = hitRate(items, pick);
        assert.ok(rate <= 0.35, `„${label} Option wählen“ trifft ${Math.round(rate * 100)} %`);
      }
      // Fachbegriffe sind von Natur aus verschieden lang, dort zählt nur die Trefferquote.
      if (name === "Vokabeln") return;
      const obvious = items.filter((q) => {
        const right = q.options.find((o) => o.correct).text.length;
        return q.options.every((o) => o.correct || right > o.text.length * 1.25);
      });
      assert.ok(obvious.length / items.length <= 0.05, `${obvious.length} Aufgaben mit deutlich längster Lösung`);
    });
  }
}
