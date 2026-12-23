const certifications = ["foundations", "administrator"];
export const paths = ["foundations", "administrator", "administrator-full"];

/**
 * Zurzeit wählbare Lernpfade. "administrator" und "administrator-full" sind vorübergehend
 * abgeschaltet: Inhalte und Lernstand bleiben erhalten. Zum Einschalten hier wieder ergänzen.
 */
export const offeredPaths = ["foundations"];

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
