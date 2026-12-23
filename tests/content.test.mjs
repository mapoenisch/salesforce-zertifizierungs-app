import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const DATA_DIR = path.resolve("sfz_app/data");
const load = (file) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));

const domains = load("exam-domains.json");
const vocabulary = load("vocabulary.json");
const definitions = load("definitions.json");
const readingPassages = load("reading-passages.json");
const questions = load("questions.json");
const practiceTasks = load("practice-tasks.json");
const weeklyPlan = load("weekly-plan.json");
const exams = load("exams.json");
const manifest = load("manifest.json");

test("Exam-Domains summieren sich je Zertifizierung auf exakt 100%", () => {
  const sums = new Map();
  for (const d of domains) {
    sums.set(d.certification, (sums.get(d.certification) || 0) + d.weightPercent);
  }
  assert.equal(sums.get("foundations"), 100);
  assert.equal(sums.get("administrator"), 100);
});

test("Alle Content-IDs sind global eindeutig und verweisen auf gültige Exam-Domains", () => {
  const domainMap = new Map(domains.map((d) => [d.id, d]));
  const seenIds = new Set();
  for (const item of [...vocabulary, ...definitions, ...readingPassages, ...questions, ...practiceTasks]) {
    assert.ok(item.id, "Fehlende ID");
    assert.equal(seenIds.has(item.id), false, `Doppelte ID: ${item.id}`);
    seenIds.add(item.id);
    if (item.examDomainId) {
      const domain = domainMap.get(item.examDomainId);
      assert.ok(domain, `Unbekannte Domain ${item.examDomainId} bei ${item.id}`);
      assert.equal(domain.certification, item.certification, `Zertifizierungs-Mismatch bei ${item.id}`);
    }
  }
});

test("Vokabeln, Definitionen, Fragen und Reading-Passagen sind strukturell vollständig", () => {
  for (const v of vocabulary) {
    assert.ok(v.clozeSentence?.includes("____"), `Fehlender Lückentext-Platzhalter bei ${v.id}`);
    assert.ok(v.options?.includes(v.correctOption), `correctOption fehlt in options bei ${v.id}`);
  }
  for (const d of definitions) {
    assert.ok(d.definition, `Fehlende Definition bei ${d.id}`);
    assert.ok(Array.isArray(d.distractorDefinitions) && d.distractorDefinitions.length >= 2, `Zu wenige Distraktoren bei ${d.id}`);
  }
  for (const q of questions) {
    const correctCount = (q.options || []).filter((o) => o.correct).length;
    if (q.type === "multiple-select") assert.ok(correctCount >= 2, `Multiple-Select braucht >=2 richtige Optionen bei ${q.id}`);
    else assert.equal(correctCount, 1, `Single-Choice braucht genau 1 richtige Option bei ${q.id}`);
  }
  for (const p of readingPassages) {
    assert.ok(Array.isArray(p.questions) && p.questions.length >= 1, `Reading-Passage ohne Fragen: ${p.id}`);
    for (const q of p.questions) {
      const correctCount = (q.options || []).filter((o) => o.correct).length;
      assert.ok(correctCount >= 1, `Teilfrage ohne richtige Option in ${p.id}`);
    }
  }
});

test("Jede Antwortoption hat eine Begründung", () => {
  const all = [...questions, ...readingPassages.flatMap((p) => p.questions || [])];
  const missing = all.filter((q) => q.options.some((o) => !o.explanation?.trim())).map((q) => q.id);
  assert.deepEqual(missing, [], `Fehlende Begründungen: ${missing.join(", ")}`);
});

test("Richtige Antworten sind über die Optionspositionen verteilt", () => {
  const all = [
    ...questions,
    ...readingPassages.flatMap((p) => p.questions || [])
  ];
  const singlePositions = new Map();
  const multiPairs = new Map();
  for (const q of all) {
    const correctIdx = q.options.map((o, i) => (o.correct ? i : -1)).filter((i) => i >= 0);
    if (correctIdx.length === 1) {
      singlePositions.set(correctIdx[0], (singlePositions.get(correctIdx[0]) || 0) + 1);
    } else {
      const key = correctIdx.join(",");
      multiPairs.set(key, (multiPairs.get(key) || 0) + 1);
    }
  }
  const singleTotal = [...singlePositions.values()].reduce((a, b) => a + b, 0);
  for (const [pos, count] of singlePositions) {
    const share = count / singleTotal;
    assert.ok(share >= 0.15 && share <= 0.4, `Single-Choice-Position ${pos} zu oft richtig: ${share.toFixed(2)}`);
  }
  const multiTotal = [...multiPairs.values()].reduce((a, b) => a + b, 0);
  for (const [pair, count] of multiPairs) {
    const share = count / multiTotal;
    assert.ok(share <= 0.4, `Multiple-Select-Kombination ${pair} zu oft richtig: ${share.toFixed(2)}`);
  }
});

test("Prüfungsfakten und Inhaltsmanifest sind vollständig und plausibel", () => {
  for (const key of ["foundations", "administrator"]) {
    const exam = exams[key];
    assert.ok(exam, `Fehlende Prüfungsfakten für ${key}`);
    for (const field of ["name", "questions", "minutes", "passing", "fee", "retakeFee", "guide"]) {
      assert.ok(exam[field] !== undefined, `Fehlendes Feld ${field} bei ${key}`);
    }
    assert.ok(Number.isInteger(exam.questions) && exam.questions > 0, `Ungültige Fragenzahl bei ${key}`);
    assert.ok(exam.passing > 50 && exam.passing < 100, `Ungültige Bestehensgrenze bei ${key}`);
    assert.ok(exam.guide.startsWith("https://help.salesforce.com/"), `Guide-Link bei ${key} zeigt nicht auf Salesforce Help`);
  }
  assert.ok(manifest.contentVersion, "manifest.json braucht contentVersion");
  assert.ok(manifest.updatedAt, "manifest.json braucht updatedAt");
});

test("Wochenplan deckt alle 3 Lernpfade über 12 Wochen vollständig ab", () => {
  for (const certPath of ["foundations", "administrator", "administrator-full"]) {
    const weeks = weeklyPlan.filter((w) => w.certification === certPath).map((w) => w.week).sort((a, b) => a - b);
    assert.deepEqual(weeks, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], `Unvollständiger Wochenplan für ${certPath}`);
  }
});

test("Umbenannte Salesforce-Produkte stehen immer mit neuem und früherem Namen", () => {
  const renamed = {
    "AppExchange": "AgentExchange",
    "Sales Cloud": "Agentforce Sales",
    "Service Cloud": "Agentforce Service",
    "Marketing Cloud": "Agentforce Marketing",
    "Commerce Cloud": "Agentforce Commerce",
    "Data Cloud": "Data 360",
    "Financial Services Cloud": "Agentforce Financial Services",
    "Nonprofit Cloud": "Agentforce Nonprofit",
    "Education Cloud": "Agentforce Education",
    "Manufacturing Cloud": "Agentforce Manufacturing",
    "Consumer Goods Cloud": "Agentforce Consumer Goods",
    "Agent Builder": "Agentforce Builder"
  };
  const dataDir = new URL("../sfz_app/data/", import.meta.url);
  const problems = [];
  const check = (value, key, where) => {
    if (Array.isArray(value)) value.forEach((v) => check(v, key, where));
    else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) check(v, k, value.id?.length > 1 ? value.id : where);
    } else if (typeof value === "string" && key !== "source") {
      // „Service Cloud User“ ist die unveränderte Bezeichnung des Kontrollkästchens am Benutzer.
      const text = value.replaceAll("Service Cloud User", "");
      for (const [before, now] of Object.entries(renamed)) {
        if (text.includes(before) !== text.includes(now)) problems.push(`${where} (${key}): ${before} / ${now}`);
      }
    }
  };
  for (const file of fs.readdirSync(dataDir).filter((f) => f.endsWith(".json"))) {
    check(JSON.parse(fs.readFileSync(new URL(file, dataDir), "utf8")), "", file);
  }
  assert.deepEqual(problems, []);
});

test("Jede Verwechslungsgefahr erklärt den ähnlichen Begriff", async () => {
  const { explainConfusables } = await import("../sfz_app/js/confusables.js");
  // Umbau: in Task 10 wieder nur gegen den Katalog prüfen, ohne content-parked
  const parked = JSON.parse(fs.readFileSync(path.resolve("content-parked/vocabulary.json"), "utf8"));
  for (const entry of vocabulary) {
    const explained = explainConfusables(entry, [...vocabulary, ...parked]);
    assert.equal(explained.length, entry.confusableTerms?.length || 0);
    for (const { term, note } of explained) assert.ok(note, `${entry.id}: „${term}“ hat keine Erklärung`);
  }
});
