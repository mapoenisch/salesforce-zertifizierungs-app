import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// Abnahme der Foundations-Inhalte: Mindestmengen, wörtliche Signalwörter, vollständige Übersetzungen.
const load = (name) => JSON.parse(fs.readFileSync(`sfz_app/data/${name}.json`, "utf8"));
const count = (list, certification) => list.filter((x) => x.certification === certification).length;
const foundations = (name) => load(name).filter((x) => x.certification === "foundations");

const MINIMUM = {
  questions: { foundations: 260, administrator: 184 },
  "reading-passages": { foundations: 39, administrator: 68 },
  vocabulary: { foundations: 84, administrator: 156 },
  definitions: { foundations: 42, administrator: 68 },
  "practice-tasks": { foundations: 8, administrator: 22 }
};

for (const [name, minimum] of Object.entries(MINIMUM)) {
  test(`${name}: Mindestmenge je Lernpfad ist erreicht`, () => {
    const list = load(name);
    for (const [certification, min] of Object.entries(minimum)) {
      const found = count(list, certification);
      assert.ok(found >= min, `${certification}: nur ${found} statt mindestens ${min}`);
    }
  });
}

const plain = (text) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
// Zitiert wird in einfachen Anführungszeichen; Apostrophe innerhalb eines Wortes zählen nicht als Ende.
const quoted = (text) => [...text.matchAll(/(?<![\p{L}\d])['‘]((?:[^'‘’]|(?<=\p{L})['’](?=\p{L}))+)['’](?![\p{L}\d])/gu)].map((m) => m[1]);

function missingQuotes(id, english, analysis) {
  const source = plain(english);
  return analysis.flatMap(quoted).filter((quote) =>
    !quote.split(/\s*(?:\.{3}|…)\s*/).filter(Boolean).every((part) => source.includes(plain(part).replace(/[.,;:?!]$/, "")))
  ).map((quote) => `${id}: ${quote}`);
}

test("Zitierte Signalwörter stehen wörtlich im englischen Text", () => {
  const options = (q) => q.options.map((o) => o.text);
  const problems = [
    ...foundations("questions").flatMap((q) => missingQuotes(q.id, [q.questionText, ...options(q)].join(" "), q.signalWordAnalysis)),
    ...foundations("reading-passages").flatMap((p) => missingQuotes(
      p.id, [p.scenario, ...p.questions.flatMap((q) => [q.text, ...options(q)])].join(" "), p.signalWordAnalysis
    ))
  ];
  assert.deepEqual(problems, []);
});

test("Foundations-Fragen und Lesetexte sind vollständig übersetzt", () => {
  const problems = [];
  // Eine deutlich kürzere Übersetzung hat Sätze verloren.
  const check = (id, en, de) => {
    if (!de?.trim()) problems.push(`${id}: Übersetzung fehlt`);
    else if (de.length < en.length * 0.7) problems.push(`${id}: Übersetzung gekürzt (${de.length}/${en.length} Zeichen)`);
  };
  for (const q of foundations("questions")) check(q.id, q.questionText, q.questionTextDe);
  for (const p of foundations("reading-passages")) {
    check(p.id, p.scenario, p.scenarioDe);
    for (const q of p.questions) check(q.id, q.text, q.questionTextDe);
  }
  assert.deepEqual(problems, []);
});
