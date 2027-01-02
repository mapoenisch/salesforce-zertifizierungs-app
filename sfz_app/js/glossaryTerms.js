// glossaryTerms.js — Findet Glossarbegriffe, die in Übungsaufgaben vorkommen.

/** Alle englischen Texte einer Aufgabe: Szenario, Fragen und Antwortoptionen. */
function textOf({ content }) {
  const questions = content.questions ?? [content];
  return [
    content.scenario,
    ...questions.flatMap(({ questionText, text, options = [] }) => [questionText ?? text, ...options.map((option) => option.text)])
  ].filter(Boolean).join("\n");
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** IDs der Vokabeln, deren Begriff als ganzes Wort vorkommt. Klammerzusätze zählen nicht, ein „s“ am Ende ist erlaubt. */
export function termsUsedIn(vocabulary, items) {
  const text = items.map(textOf).join("\n");
  return new Set(vocabulary.filter(({ term }) => {
    const name = escapeRegExp(term.replace(/ \(.*$/, ""));
    return new RegExp(`(?<!\\w)${name}s?(?!\\w)`, "i").test(text);
  }).map(({ id }) => id));
}
