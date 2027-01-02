// tests/e2e/helpers.mjs — gemeinsame Schritte der Browser-Tests.

/** Beantwortet die Prüfungsfrage, mit der jede neue Einheit beginnt, und geht zur nächsten Aufgabe. */
export async function answerFirstQuestion(page) {
  await page.waitForSelector(".fallakte");
  const check = page.locator(".fallakte button", { hasText: /^Antwort (prüfen|abgeben)/ });
  const options = page.locator(".fallakte .fall-option");
  // Bei Mehrfachauswahl lässt sich erst mit der verlangten Anzahl prüfen.
  for (let i = 0; i < await options.count() && !(await check.isEnabled()); i += 1) await options.nth(i).click();
  await check.click();
  await page.locator(".confidence-wrap .primary-btn").click();
  await page.waitForSelector("text=/· 2 von \\d+/");
}
