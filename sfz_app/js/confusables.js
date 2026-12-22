// confusables.js — Erklärt zu einer Vokabel die leicht verwechselbaren Begriffe.
// Quelle ist der Glossareintrag des anderen Begriffs, sonst ein Hinweis aus `confusableNotes`.

export function explainConfusables(content, vocabulary) {
  return (content.confusableTerms || []).map((term) => {
    const name = term.replace(/ \(Legacy\)$/, "").toLowerCase();
    const matches = vocabulary.filter((entry) => entry.term.toLowerCase() === name);
    const match = matches.find((entry) => entry.certification === content.certification) || matches[0];
    return { term, note: content.confusableNotes?.[term] || match?.germanExplanation || "" };
  });
}
