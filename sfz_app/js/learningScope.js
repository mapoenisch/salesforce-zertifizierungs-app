const certifications = ["foundations", "administrator"];
const paths = ["foundations", "administrator", "administrator-full"];

/**
 * Zurzeit wählbare Lernpfade. "administrator" und "administrator-full" sind vorübergehend
 * abgeschaltet: Inhalte und Lernstand bleiben erhalten. Zum Einschalten hier wieder ergänzen.
 */
export const offeredPaths = ["foundations"];

export function belongsToTrainer(record) {
  return certifications.includes(record?.certification);
}

export function supportedPath(path) {
  return offeredPaths.includes(path) ? path : null;
}

/** Gültiger, aber zurzeit abgeschalteter Lernpfad. */
export function isPausedPath(path) {
  return paths.includes(path) && !offeredPaths.includes(path);
}
