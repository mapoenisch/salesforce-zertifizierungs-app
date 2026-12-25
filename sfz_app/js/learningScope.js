const certifications = ["foundations", "administrator"];
export const paths = ["foundations", "administrator", "administrator-full"];

/**
 * Wählbare Lernpfade. Wer einen Pfad hier entfernt, pausiert ihn: Inhalte und Lernstand bleiben
 * erhalten, der Einstieg erklärt die Pause.
 */
export const offeredPaths = ["foundations", "administrator", "administrator-full"];

export function belongsToTrainer(record) {
  return certifications.includes(record?.certification);
}

/** Gehört der Inhalt zu einem zurzeit wählbaren Lernpfad? */
export function isOfferedContent(record) {
  return offeredPaths.some((path) => path === record?.certification || path === "administrator-full");
}

export function supportedPath(path) {
  return offeredPaths.includes(path) ? path : null;
}

/** Gültiger, aber zurzeit abgeschalteter Lernpfad. */
export function isPausedPath(path) {
  return paths.includes(path) && !offeredPaths.includes(path);
}
