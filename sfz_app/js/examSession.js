// examSession.js — DOM-freie Logik für Auswahl, Aufteilung und Bewertung von Prüfungsaufgaben.
// Wird von Tempotraining und Vollprüfung (views/quiz.js) genutzt und ist unabhängig testbar.

import { isOlderVersion, shuffle } from "./utils.js";

export const MINI_EXAM_COUNT = 10;
export const MINI_EXAM_SECONDS = 10 * 60;
/** So viele Fragen desselben Unterthemas (`topicKey`) enthält eine Prüfung höchstens, solange der Pool reicht. */
export const MAX_PER_TOPIC = 2;

const FULL_EXAM_LABELS = {
  foundations: "Vollprüfung Foundations",
  administrator: "Vollprüfung Administrator"
};

/**
 * Liefert Umfang, Zeit und Bestehensgrenze eines Prüfungstyps. Die Vollprüfung nutzt die
 * offiziellen Werte aus data/exams.json. Entwürfe ohne Typ stammen aus der Zeit vor der
 * Vollprüfung und gehören zum Tempotraining.
 */
export function examConfig(type, exams) {
  if (Object.hasOwn(FULL_EXAM_LABELS, type) && exams?.[type]) {
    const { questions, unscoredQuestions = 0, minutes, passing } = exams[type];
    return { type, label: FULL_EXAM_LABELS[type], count: questions, unscored: unscoredQuestions, seconds: minutes * 60, passing };
  }
  return { type: "mini", label: "Tempotraining", count: MINI_EXAM_COUNT, unscored: 0, seconds: MINI_EXAM_SECONDS, passing: null };
}

/** Alle prüfbaren Inhalte einer Zertifizierung, unabhängig von den Übungsfiltern. */
export function fullExamPool(items, certification) {
  return items.filter((item) => isExamEligible(item) && item.content.certification === certification);
}

/** Vergleicht mit dem ungerundeten Ergebnis, damit Aufrunden niemanden bestehen lässt. */
export function examPassed(correct, total, passing) {
  return total > 0 && correct * 100 >= passing * total;
}

export function isExamEligible(item) {
  return item.contentType === "question" || item.contentType === "readingPassage";
}

/**
 * Fächert Reading-Passagen in ihre Teilfragen auf. Jede Teilfrage erhält einen stabilen
 * Schlüssel aus Passagen-ID und Teilfragen-ID (nicht aus dem Array-Index), damit ein
 * gespeicherter Prüfungsentwurf eine Umsortierung der Teilfragen übersteht.
 */
export function expandExamItems(pool) {
  const expanded = [];
  for (const item of pool) {
    if (item.contentType === "readingPassage") {
      const subQuestions = item.content.questions || [];
      subQuestions.forEach((q, subIndex) => {
        const stablePart = q.id ? String(q.id) : String(subIndex);
        expanded.push({
          item,
          key: `${item.content.id}#${stablePart}`,
          legacyKey: `${item.content.id}#${subIndex}`,
          q: { ...q, scenario: item.content.scenario, scenarioDe: item.content.scenarioDe, source: item.content },
          subIndex,
          subTotal: subQuestions.length
        });
      });
    } else {
      expanded.push({
        item,
        key: item.content.id,
        legacyKey: item.content.id,
        q: { ...item.content, source: item.content },
        subIndex: 0,
        subTotal: 1
      });
    }
  }
  return expanded;
}

/**
 * Stellt die Fragen eines gespeicherten Prüfungsentwurfs wieder her. Fragen, die seit dem Start
 * entfernt wurden oder eine andere Lösung haben, entfallen und zählen nicht zum Ergebnis.
 * Die gespeicherten Antworten passen bei ihnen nicht mehr zu den Optionen.
 */
export function restoreExamEntries(saved, items) {
  const byKey = new Map();
  for (const entry of expandExamItems(items.filter(isExamEligible))) {
    byKey.set(entry.key, entry);
    // Alte Entwürfe speicherten Passagenteilfragen über den Array-Index (`passage#0`).
    if (entry.legacyKey !== entry.key) byKey.set(entry.legacyKey, entry);
  }
  const unscoredKeys = new Set(Array.isArray(saved.unscoredKeys) ? saved.unscoredKeys : []);
  // Entwürfe aus v2.1 kennen die Angabe nicht.
  const knownKeys = Array.isArray(saved.knownKeys) ? new Set(saved.knownKeys) : null;
  const restored = saved.examKeys.map((key) => {
    const entry = byKey.get(key);
    const changedIn = entry?.item.content.keyChangedIn;
    if (!entry || (changedIn && isOlderVersion(saved.contentVersion, changedIn))) return undefined;
    return {
      ...entry,
      ...(unscoredKeys.has(key) && { scored: false }),
      ...(knownKeys && { known: knownKeys.has(key) })
    };
  });
  const entries = restored.filter(Boolean);
  const position = Number.isInteger(saved.current) ? Math.max(0, saved.current) : 0;
  const kept = restored.slice(0, position).filter(Boolean).length;
  return { entries, removed: restored.length - entries.length, current: Math.max(0, Math.min(entries.length - 1, kept)) };
}

/**
 * Verteilt die Plätze nach Exam-Gewicht. Die Zähleinheit ist die einzelne sichtbare Frage,
 * nicht die übergeordnete Passage: Acht dreiteilige Passagen ergeben 24 Fragen, von denen
 * genau `limit` ausgewählt werden. `unscored` weitere Fragen kommen wie in der echten Prüfung
 * ohne Wertung dazu (`scored: false`) und stehen verstreut zwischen den gewerteten.
 * Lesetexte und Unterthemen wiederholen sich nur, wenn die Domain sonst nicht voll würde.
 * Mit `knownIds` kommen in jeder Domain ungesehene Inhalte zuerst, jeder Eintrag trägt dann `known`.
 */
export function selectExamEntries(pool, domains, limit, unscored = 0, knownIds = null) {
  const groups = new Map();
  let entries = shuffle(expandExamItems(pool));
  if (knownIds) {
    entries = entries.map((entry) => ({ ...entry, known: knownIds.has(entry.item.content.id) }))
      .sort((a, b) => Number(a.known) - Number(b.known));
  }
  for (const entry of entries) {
    const id = entry.item.content.examDomainId;
    if (!groups.has(id)) groups.set(id, { items: [], weight: domains.get(id)?.weightPercent || 1 });
    groups.get(id).items.push(entry);
  }
  // Gilt für gewertete und ungewertete Fragen gemeinsam und über alle Domains hinweg.
  const seen = { passages: new Set(), topics: new Map() };
  const scored = takeByWeight([...groups.values()], limit, seen);
  const extra = takeByWeight([...groups.values()], unscored, seen).map((entry) => ({ ...entry, scored: false }));
  return shuffle([...scored, ...extra]);
}

/** Entnimmt den Gruppen bis zu `limit` Fragen, möglichst nah an den Gewichten. */
function takeByWeight(groups, limit, seen) {
  const totalWeight = groups.reduce((total, group) => total + group.weight, 0);
  const count = Math.min(limit, groups.reduce((total, group) => total + group.items.length, 0));
  const used = new Map(groups.map((group) => [group, 0]));
  const priority = (group) => count * group.weight / totalWeight - used.get(group);
  const selection = [];
  while (selection.length < count) {
    const [next] = groups.filter((group) => group.items.length).sort((a, b) => priority(b) - priority(a));
    selection.push(takeEntry(next.items, seen));
    used.set(next, used.get(next) + 1);
  }
  return selection;
}

/**
 * Zieht aus einer Domain zuerst eine Frage mit neuem Lesetext und freiem Unterthema, sonst
 * eine mit neuem Lesetext, sonst irgendeine. Ohne `topicKey` gilt keine Themengrenze.
 */
function takeEntry(entries, seen) {
  const passageId = ({ item }) => item.contentType === "readingPassage" ? item.content.id : null;
  const isNewCase = (entry) => !seen.passages.has(passageId(entry));
  const topicIsFree = ({ item }) => (seen.topics.get(item.content.topicKey) || 0) < MAX_PER_TOPIC;
  let index = entries.findIndex((entry) => isNewCase(entry) && topicIsFree(entry));
  if (index < 0) index = entries.findIndex(isNewCase);
  const [entry] = entries.splice(Math.max(0, index), 1);
  const passage = passageId(entry);
  const { topicKey } = entry.item.content;
  if (passage) seen.passages.add(passage);
  if (topicKey) seen.topics.set(topicKey, (seen.topics.get(topicKey) || 0) + 1);
  return entry;
}

/** Behält Lernstand-ID und Szenario einer Passage, übt aber nur die betroffenen Teilfragen. */
export function reviewPracticeItems(entries) {
  const items = new Map();
  const fullCounts = new Map();
  for (const { item, q } of entries) {
    const id = item.content.id;
    if (item.contentType !== "readingPassage") {
      items.set(id, item);
      continue;
    }
    if (!items.has(id)) {
      fullCounts.set(id, item.content.questions?.length || 0);
      items.set(id, { ...item, content: { ...item.content, questions: [] } });
    }
    const target = items.get(id);
    if (!target.content.questions.some((existing) => existing.id && existing.id === q.id)) {
      target.content.questions.push(q);
    }
  }
  for (const item of items.values()) {
    if (item.contentType !== "readingPassage") continue;
    item.partialPassage = item.content.questions.length < (fullCounts.get(item.content.id) || 0);
    item.fullQuestionCount = fullCounts.get(item.content.id) || item.content.questions.length;
  }
  return [...items.values()];
}

/** Bewertet jede sichtbare Frage. Unbeantwortete Fragen gelten als nicht richtig. */
export function gradeExamEntries(entries, answers) {
  return entries.map(({ item, key, q, subIndex, subTotal, scored, known }, index) => {
    const selected = answers.get(key) || new Set();
    const correctIds = q.options.filter((option) => option.correct).map((option) => option.id);
    const correct = correctIds.length === selected.size && correctIds.every((id) => selected.has(id));
    return { item, key, q, index, selected, correct, subIndex, subTotal, scored: scored !== false, known };
  });
}

/** Nur diese Antworten bestimmen das Prüfungsergebnis. */
export function scoredResults(graded) {
  return graded.filter(({ scored }) => scored !== false);
}

/** Prüfungsergebnis: Offene Fragen zählen als nicht richtig, ungewertete gar nicht. */
export function examScore(graded) {
  const scored = scoredResults(graded);
  const correct = scored.filter((entry) => entry.correct && entry.selected.size).length;
  return { correct, total: scored.length, percent: scored.length ? Math.round(correct / scored.length * 100) : 0 };
}

/** Zählt richtige und gestellte gewertete Fragen je Exam-Domain, das schwächste Thema zuerst. */
export function summarizeExamDomains(graded) {
  const byDomain = new Map();
  for (const { item, correct } of scoredResults(graded)) {
    const id = item.content.examDomainId;
    if (!byDomain.has(id)) byDomain.set(id, { id, correct: 0, total: 0 });
    const domain = byDomain.get(id);
    domain.total += 1;
    if (correct) domain.correct += 1;
  }
  return [...byDomain.values()].sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total);
}

/**
 * Fasst bewertete Fragen für den Lernstand zusammen.
 *
 * Eine Reading-Passage zählt nur dann als vollständige Passage, wenn alle ihre Teilfragen
 * in diesem Versuch vorkamen und beantwortet wurden. Sonst entsteht ein ausdrücklich
 * partieller Aktivitätseintrag ohne SM-2-Fortschritt (siehe learning.saveAnswers).
 */
export function aggregateExamAnswers(graded, timeByKey = new Map()) {
  const groups = new Map();
  for (const entry of graded) {
    const id = entry.item.content.id;
    const isPassage = entry.item.contentType === "readingPassage";
    if (!groups.has(id)) {
      groups.set(id, {
        item: entry.item,
        isPassage,
        total: isPassage ? (entry.item.content.questions?.length || 1) : 1,
        present: 0,
        answered: 0,
        allCorrect: true,
        responseTimeMs: 0
      });
    }
    const group = groups.get(id);
    group.present += 1;
    group.responseTimeMs += Math.round(timeByKey.get(entry.key) || 0);
    if (entry.selected.size) {
      group.answered += 1;
      if (!entry.correct) group.allCorrect = false;
    }
  }

  const answers = [];
  for (const group of groups.values()) {
    if (!group.answered) continue;
    const complete = group.present === group.total && group.answered === group.total;
    answers.push({
      item: group.item,
      correct: group.allCorrect,
      responseTimeMs: group.responseTimeMs,
      partial: !complete,
      answeredSubquestions: group.answered,
      totalSubquestions: group.total
    });
  }
  return answers;
}

/** Gewertete Fragen getrennt nach neu und schon bekannt. Ohne Angabe (Entwurf aus v2.1, Tempotraining) null. */
export function summarizeNewQuestions(graded) {
  const scored = scoredResults(graded);
  if (!scored.length || scored.some(({ known }) => typeof known !== "boolean")) return null;
  const fresh = scored.filter(({ known }) => !known);
  return {
    known: scored.length - fresh.length,
    total: scored.length,
    newCorrect: fresh.filter(({ correct, selected }) => correct && selected.size).length,
    newTotal: fresh.length
  };
}

/** Ein Satz zur Aussagekraft des Ergebnisses. */
export function newQuestionsText(summary) {
  if (!summary) return "";
  const { known, total, newCorrect, newTotal } = summary;
  if (!known) return `Alle ${total} gewerteten Fragen waren neu für dich.`;
  if (!newTotal) return `Alle ${total} gewerteten Fragen kanntest du schon. Das Ergebnis misst deshalb auch dein Gedächtnis.`;
  if (newTotal === 1) return `${known} von ${total} gewerteten Fragen kanntest du schon. Die eine neue hast du ${newCorrect ? "" : "nicht "}richtig.`;
  const percent = Math.round(newCorrect / newTotal * 100);
  return `${known} von ${total} gewerteten Fragen kanntest du schon. Von den ${newTotal} neuen hast du ${newCorrect} richtig (${percent} %).`;
}

/** Inhalte mit offen gelassenen Fragen. Die Auswertung zeigt ihre Lösung, beim nächsten Mal sind sie also nicht mehr neu. */
export function openContentIds(graded) {
  return [...new Set(graded.filter(({ selected }) => !selected.size).map(({ item }) => item.content.id))];
}
