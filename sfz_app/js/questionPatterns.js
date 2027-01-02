// questionPatterns.js — Erkennt am englischen Text, wie eine Prüfungsfrage gebaut ist (Frageart).

/** So oft soll jede Frageart bis zur Prüfung mindestens vorkommen. */
export const PATTERN_GOAL = 6;

/** Die erste passende Frageart gewinnt. „multi“ hängt am Fragetyp, „plain“ ist der Rest. */
export const PATTERNS = [
  {
    id: "multi",
    label: "Mehrere Antworten",
    tip: "Zähle zuerst, wie viele Antworten verlangt sind. Prüfe dann jede Option einzeln: Erfüllt sie die Anforderung, ja oder nein?"
  },
  {
    id: "negation",
    label: "Verneinung",
    words: /\b(not|cannot|\w+n't|never|except|no longer|unable)\b/i,
    tip: "Suche das Wort, das verneint, und sag den Satz in eigenen Worten: Was soll nicht passieren oder was fehlt?"
  },
  {
    id: "constraint",
    label: "Vorgabe oder Einschränkung",
    words: /\b(without|(?<!read-)only|must|ensure|at least|at most|no more than|up to|exactly|instead of|rather than)\b/i,
    tip: "Markiere die Bedingung. Streiche zuerst jede Option, die sie verletzt, auch wenn sie sonst funktioniert."
  },
  {
    id: "best",
    label: "Beste Lösung",
    words: /\b(best|most appropriate|most efficient|recommend\w*|easiest|simplest|fastest)\b/i,
    tip: "Oft funktionieren mehrere Optionen. Gesucht ist die, die mit dem geringsten Aufwand genau passt."
  },
  {
    id: "plain",
    label: "Situation und Funktion",
    tip: "Lies zuerst den letzten Satz. Suche dann im Szenario nur, was diese Frage beantwortet."
  }
];

/** Frageart einer einzelnen Frage. */
export function patternOf({ type, text, scenario = "" }) {
  if (type !== "single-choice") return "multi";
  const plainText = `${scenario} ${text}`.replaceAll("’", "'");
  return PATTERNS.find(({ words }) => words?.test(plainText))?.id ?? "plain";
}

/** Fragearten einer Aufgabe, eine je Frage. Vokabeln und Definitionen haben keine. */
export function itemPatterns({ content, contentType }) {
  if (contentType === "question") return [patternOf({ type: content.type, text: content.questionText })];
  if (contentType !== "readingPassage") return [];
  return content.questions.map(({ type, text }) => patternOf({ type, text, scenario: content.scenario }));
}

/** Fragearten, die in den Aufgaben vorkommen. Foundations hat keine Fragen mit mehreren Antworten. */
export function patternsIn(items) {
  const found = new Set(items.flatMap(itemPatterns));
  return PATTERNS.filter(({ id }) => found.has(id));
}

/** Wie oft kam jede Frageart der Aufgaben in den bekannten davon vor? `isKnown` prüft die Inhalts-ID. */
export function patternCounts(items, isKnown) {
  const counts = new Map(patternsIn(items).map(({ id }) => [id, 0]));
  for (const item of items) {
    if (!isKnown(item.content.id)) continue;
    for (const id of itemPatterns(item)) counts.set(id, counts.get(id) + 1);
  }
  return counts;
}

/** Aufgaben, die bis zum Ziel je gezählter Frageart noch fehlen. */
export function patternGap(counts) {
  return [...counts.values()].reduce((total, count) => total + Math.max(0, PATTERN_GOAL - count), 0);
}
