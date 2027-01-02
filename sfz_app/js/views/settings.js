// views/settings.js — Theme, Tagesziel, Startdatum, JSON-Export/-Import.

import { state, allLearnableContent, pathCertifications, saveSettings, subscribe } from "../state.js";
import { minutesFor } from "../dailyQueue.js";
import { dueForPath } from "../learning.js";
import { patternCounts, patternGap } from "../questionPatterns.js";
import {
  chooseBackupFolder, isAutoBackupSupported, isShareSupported, readAutoBackupStatus, shareBackup, stopAutoBackup, writeBackupNow
} from "../autoBackup.js";
import { markExported } from "../backupReminder.js";
import { createBackupFile, downloadBackup, exportData, readBackup, restoreBackup, resetAllProgress } from "../exportImport.js";
import { offeredPaths } from "../learningScope.js";
import { dailyMinutesNeeded, examCountdown, examDateError } from "../weeklyPlan.js";
import { restartTour } from "../tourSteps.js";
import { applyTheme, el, clear, confirmDialog, formatDateDE, isCalendarDate } from "../utils.js";

export async function render(container, ctx) {
  clear(container);
  container.appendChild(el("h1", { text: "Einstellungen" }));

  // Theme
  const themeCard = el("div", { class: "card" });
  themeCard.appendChild(el("h2", { text: "Darstellung" }));
  const themeToggle = el("button", { class: "secondary-btn", text: state.settings.theme === "dark" ? "Zum hellen Design wechseln" : "Zum dunklen Design wechseln", attrs: { type: "button", "data-tour": "theme" } });
  themeToggle.addEventListener("click", () => {
    const next = state.settings.theme === "dark" ? "light" : "dark";
    saveSettings({ theme: next });
    applyTheme(next);
    themeToggle.textContent = next === "dark" ? "Zum hellen Design wechseln" : "Zum dunklen Design wechseln";
  });
  themeCard.appendChild(themeToggle);
  container.appendChild(themeCard);

  container.appendChild(renderPathCard(ctx));

  // Tagesziel + Startdatum
  const goalCard = el("div", { class: "card settings-goal-card" });
  goalCard.appendChild(el("h2", { text: "Lernziel" }));

  const goalStatus = el("p", { class: "item-hint settings-goal-status", attrs: { role: "status" } });

  const minutesLabel = el("label", { class: "filter-field" });
  minutesLabel.appendChild(el("span", { text: "Tagesziel (Minuten)" }));
  const minutesInput = el("input", { attrs: { type: "number", name: "dailyMinutes", autocomplete: "off", inputmode: "numeric", min: "5", max: String(MAX_DAILY_MINUTES), value: String(state.settings.dailySessionMinutesTarget) } });
  minutesInput.addEventListener("change", () => {
    const minutes = minutesInput.valueAsNumber;
    if (Number.isInteger(minutes) && minutes >= 5 && minutes <= 120) {
      saveSettings({ dailySessionMinutesTarget: minutes });
      goalStatus.classList.remove("status-error");
      minutesInput.removeAttribute("aria-invalid");
      minutesInput.value = String(minutes);
      goalStatus.textContent = `Tagesziel auf ${minutes} Min. gespeichert.`;
    } else {
      goalStatus.classList.add("status-error");
      minutesInput.setAttribute("aria-invalid", "true");
      goalStatus.textContent = "Ungültiges Tagesziel (erlaubt: 5 bis 120 Minuten).";
    }
  });
  minutesLabel.appendChild(minutesInput);
  goalCard.appendChild(minutesLabel);

  const startLabel = el("label", { class: "filter-field" });
  startLabel.appendChild(el("span", { text: "Startdatum der 12-Wochen-Planung" }));
  const startInput = el("input", { attrs: { type: "date", name: "startDate", autocomplete: "off", value: state.settings.startDate } });
  startInput.addEventListener("change", () => {
    const { examDate } = state.settings;
    if (isCalendarDate(startInput.value) && examDate && startInput.value > examDate) {
      goalStatus.classList.add("status-error");
      startInput.setAttribute("aria-invalid", "true");
      goalStatus.textContent = "Das Startdatum liegt nach deinem Prüfungstermin. Ändere zuerst den Termin.";
    } else if (isCalendarDate(startInput.value)) {
      saveSettings({ startDate: startInput.value });
      goalStatus.classList.remove("status-error");
      startInput.removeAttribute("aria-invalid");
      startInput.value = state.settings.startDate;
      goalStatus.textContent = `Startdatum auf ${startInput.value} gespeichert.`;
    } else {
      goalStatus.classList.add("status-error");
      startInput.setAttribute("aria-invalid", "true");
      goalStatus.textContent = "Ungültiges Datum (erwartet JJJJ-MM-TT).";
    }
  });
  startLabel.appendChild(startInput);
  goalCard.appendChild(startLabel);
  goalCard.append(...renderExamDate(ctx, goalStatus));
  goalCard.appendChild(goalStatus);

  container.appendChild(goalCard);

  // Tutorial
  container.appendChild(el("div", { class: "card" }, [
    el("h2", { text: "Tutorial" }),
    el("p", { class: "item-hint", text: "Zeigt die Erklärungen zu allen Schaltflächen noch einmal, beginnend auf der Seite „Heute“." }),
    el("button", {
      class: "secondary-btn",
      text: "Tutorial erneut starten",
      attrs: { type: "button", "data-tour": "restart" },
      on: {
        click: () => {
          restartTour();
          ctx.navigate("#/dashboard");
        }
      }
    })
  ]));

  // Export/Import
  const dataCard = el("div", { class: "card" });
  dataCard.appendChild(el("h2", { text: "Sicherung" }));
  dataCard.appendChild(el("p", {
    class: "item-hint",
    text: "Sichert Lernstand, Prüfungsergebnisse, Praxisaufgaben-Status und Einstellungen als JSON-Datei. Beim Einspielen eines Lernstands werden bestehende Sitzungsentwürfe verworfen. Eine Sicherung ohne Lernaktivität stellt nur Einstellungen wieder her."
  }));
  dataCard.appendChild(el("p", {
    class: "item-hint",
    text: "Nicht enthalten sind laufende Prüfungen und angefangene Einheiten. Nutzen mehrere Personen dasselbe Browserprofil, teilen sie sich einen Lernstand."
  }));

  const manifest = state.content?.manifest;
  if (manifest?.contentVersion) {
    dataCard.appendChild(el("p", {
      class: "item-hint",
      text: `Inhaltsstand: Version ${manifest.contentVersion} (${manifest.updatedAt || "ohne Datum"})`
    }));
  }

  const exportBtn = el("button", { class: "primary-btn", text: "Lernstand exportieren", attrs: { type: "button", "data-tour": "export" } });
  const status = el("p", { attrs: { role: "status" } });
  exportBtn.addEventListener("click", async () => {
    try {
      await exportData();
    } catch {
      status.textContent = "Die Sicherung konnte nicht exportiert werden.";
    }
  });
  if (isAutoBackupSupported()) dataCard.appendChild(renderAutoBackup());
  if (!isAutoBackupSupported() && isShareSupported()) {
    dataCard.appendChild(el("button", {
      class: "secondary-btn",
      text: "Sicherung teilen",
      attrs: { type: "button" },
      on: {
        click: async () => {
          status.textContent = "";
          try {
            const file = await createBackupFile();
            const result = await shareBackup(file);
            if (result === "unsupported") downloadBackup(file);
            if (result === "shared") markExported();
            status.textContent = { shared: "Sicherung geteilt.", unsupported: "Teilen war nicht möglich. Die Sicherung wurde heruntergeladen." }[result] ?? "";
          } catch {
            status.textContent = "Die Sicherung konnte nicht erstellt werden.";
          }
        }
      }
    }));
  }
  dataCard.appendChild(exportBtn);

  const importBtn = el("button", { class: "secondary-btn", text: "Lernstand importieren…", attrs: { type: "button", "data-tour": "import" } });
  const importInput = el("input", { attrs: { type: "file", accept: ".json,application/json", hidden: "" } });
  let dataOperationPending = false;
  importBtn.addEventListener("click", () => {
    if (!dataOperationPending) importInput.click();
  });
  importInput.addEventListener("change", async () => {
    const file = importInput.files[0];
    importInput.value = "";
    if (!file || dataOperationPending) return;
    dataOperationPending = true;
    importBtn.setAttribute("aria-disabled", "true");
    status.textContent = "";
    try {
      const backup = await readBackup(file);
      if (ctx.signal.aborted) return;
      importBtn.removeAttribute("aria-disabled");
      importBtn.focus();
      const hasResults = Boolean(backup.examResults?.length);
      const resultsNote = hasResults ? " Prüfungsergebnisse aus der Sicherung kommen zu deinen vorhandenen dazu." : "";
      const confirmed = await confirmDialog(
        backup.settingsOnly
          ? (backup.skipped.progress || backup.skipped.activity
            ? "Der Lernstand in dieser Sicherung gehört nur zu nicht mehr vorhandenen Inhalten. Übernommen werden nur Einstellungen und erledigte Praxisaufgaben."
            : hasResults ? "Diese Sicherung enthält Einstellungen und Prüfungsergebnisse, aber keinen weiteren Lernstand." : "Diese Sicherung enthält nur Einstellungen.") +
            resultsNote + " Dein Lernstand und deine Sitzungsentwürfe bleiben erhalten."
          : `Die Sicherung enthält ${backup.progress.length} Fortschrittsdatensätze und ` +
            `${backup.activity.length} Aktivitäten. Sie ersetzt deinen Lernstand, deine Praxisaufgaben und verwirft deine Sitzungsentwürfe.` +
            resultsNote +
            (backup.skipped && (backup.skipped.progress || backup.skipped.activity)
              ? ` ${backup.skipped.progress + backup.skipped.activity} Einträge zu nicht mehr vorhandenen Inhalten werden übersprungen.`
              : ""),
        {
          confirmText: backup.settingsOnly ? (hasResults ? "Sicherung übernehmen" : "Einstellungen übernehmen") : "Lernstand ersetzen",
          cancelText: "Abbrechen",
          danger: !backup.settingsOnly,
          signal: ctx.signal
        }
      );
      if (!confirmed || ctx.signal.aborted) return;
      importBtn.setAttribute("aria-disabled", "true");
      const { settingsSaved, draftsCleared, resultsSaved } = await restoreBackup(backup);
      const resultsWarning = !resultsSaved && "Die Prüfungsergebnisse konnten nicht übernommen werden. Gib Speicherplatz frei und importiere die Sicherung noch einmal.";
      applyTheme(state.settings.theme);
      themeToggle.textContent = state.settings.theme === "dark" ? "Zum hellen Design wechseln" : "Zum dunklen Design wechseln";
      const pathSelect = container.querySelector('select[name="certificationPath"]');
      if (pathSelect) pathSelect.value = state.settings.certificationPath;
      minutesInput.value = state.settings.dailySessionMinutesTarget;
      startInput.value = state.settings.startDate;
      if (backup.settingsOnly) {
        status.textContent = [
          settingsSaved ? "Einstellungen übernommen." : "Die Einstellungen konnten nicht übernommen werden.",
          hasResults && resultsSaved && "Prüfungsergebnisse übernommen.",
          resultsWarning
        ].filter(Boolean).join(" ");
      } else {
        status.textContent = [
          "Lernstand importiert.",
          backup.skipped && (backup.skipped.progress || backup.skipped.activity)
            ? `${backup.skipped.progress + backup.skipped.activity} Einträge zu nicht mehr vorhandenen Inhalten wurden übersprungen.`
            : "",
          !settingsSaved && "Die Einstellungen konnten nicht übernommen werden.",
          resultsWarning,
          !draftsCleared && "Die Sitzungsentwürfe konnten nicht gelöscht werden."
        ].filter(Boolean).join(" ");
      }
    } catch (error) {
      status.textContent = `Import fehlgeschlagen. ${error.message}`;
    } finally {
      importBtn.removeAttribute("aria-disabled");
      dataOperationPending = false;
    }
  });
  dataCard.append(importBtn, importInput, status);

  container.appendChild(dataCard);

  // Gefahrenzone: Lernfortschritt zurücksetzen
  const dangerCard = el("div", { class: "card danger-zone" });
  dangerCard.appendChild(el("h2", { text: "Gefahrenzone" }));
  dangerCard.appendChild(el("p", {
    class: "item-hint",
    text: "Löscht Wiederholungen, Ergebnisse, Statistiken, den Praxisaufgaben-Status und Sitzungsentwürfe. Darstellung, Lernpfad und Tagesziel bleiben erhalten."
  }));

  const resetBtn = el("button", { class: "danger-btn", text: "Lernfortschritt löschen", attrs: { type: "button" } });
  const resetStatus = el("p", { attrs: { role: "status" } });
  resetBtn.addEventListener("click", async () => {
    if (dataOperationPending) return;
    dataOperationPending = true;
    resetStatus.textContent = "";
    try {
      const confirmed = await confirmDialog("Lernfortschritt und Sitzungsentwürfe endgültig löschen?", {
        confirmText: "Fortschritt löschen",
        cancelText: "Abbrechen",
        danger: true,
        signal: ctx.signal
      });
      if (!confirmed || ctx.signal.aborted) return;
      resetBtn.setAttribute("aria-disabled", "true");
      const { settingsSaved, draftsCleared, resultsCleared } = await resetAllProgress();
      if (!settingsSaved || !draftsCleared || !resultsCleared) {
        resetStatus.textContent = [
          "Lernstand gelöscht.",
          !settingsSaved && "Das Startdatum konnte nicht gespeichert werden.",
          !resultsCleared && "Die Prüfungsergebnisse konnten nicht gelöscht werden.",
          !draftsCleared && "Die Sitzungsentwürfe konnten nicht gelöscht werden."
        ].filter(Boolean).join(" ");
        return;
      }
      if (!ctx.signal.aborted) ctx.navigate("#/dashboard");
    } catch {
      resetStatus.textContent = "Der Lernstand konnte nicht gelöscht werden.";
    } finally {
      resetBtn.removeAttribute("aria-disabled");
      dataOperationPending = false;
    }
  });
  dangerCard.append(resetBtn, resetStatus);

  container.appendChild(dangerCard);
}

/** Optionaler Prüfungstermin samt Zeitbedarf. Er aktualisiert sich auch, wenn sich Tagesziel, Start oder Lernpfad ändern. */
function renderExamDate(ctx, goalStatus) {
  const input = el("input", { attrs: { type: "date", name: "examDate", autocomplete: "off" } });
  const removeBtn = el("button", { class: "secondary-btn", text: "Termin entfernen", attrs: { type: "button" } });
  const need = el("p", { class: "item-hint exam-need" });

  function refresh() {
    input.value = state.settings.examDate ?? "";
    input.removeAttribute("aria-invalid");
    removeBtn.hidden = !state.settings.examDate;
    need.textContent = examNeedText();
  }
  function report(text, isError = false) {
    goalStatus.classList.toggle("status-error", isError);
    goalStatus.textContent = text;
  }

  input.addEventListener("change", () => {
    const error = examDateError(input.value, state.settings.startDate);
    if (error) {
      input.setAttribute("aria-invalid", "true");
      report(error, true);
      return;
    }
    saveSettings({ examDate: input.value });
    report(`Prüfungstermin auf ${formatDateDE(input.value)} gespeichert.`);
  });
  removeBtn.addEventListener("click", () => {
    saveSettings({ examDate: null });
    report("Prüfungstermin entfernt. Es gilt wieder der Plan über zwölf Wochen.");
    input.focus();
  });
  ctx.signal.addEventListener("abort", subscribe(refresh), { once: true });
  refresh();
  return [el("label", { class: "filter-field" }, [el("span", { text: "Prüfungstermin (optional)" }), input]), removeBtn, need];
}

/** Darunter reicht die Zeit nicht, um jede Frageart sechsmal zu üben: Pro Tag kommen nur wenige neue Aufgaben. */
const PATTERN_GOAL_MIN_DAYS = 14;

/** Das höchste einstellbare Tagesziel. Darüber wäre eine Minutenangabe nicht mehr zu schaffen. */
const MAX_DAILY_MINUTES = 120;

function examNeedText() {
  const { certificationPath: path, examDate, dailySessionMinutesTarget } = state.settings;
  const countdown = examCountdown(examDate);
  if (!countdown) return "Mit einem Termin passt sich der Lernplan an die verbleibende Zeit an.";
  if (countdown.days <= 0) return `${countdown.text}.`;
  const certifications = pathCertifications(path);
  const items = allLearnableContent().filter(({ content }) => certifications.includes(content.certification));
  const isKnown = (id) => state.progressByContentId.has(id);
  const openPatternTasks = patternGap(patternCounts(items, isKnown));
  const minutes = dailyMinutesNeeded({
    examDate,
    openVocabulary: items.filter(({ content, contentType }) => contentType === "vocabulary" && !isKnown(content.id)).length,
    openPatternTasks,
    dueMinutes: minutesFor(dueForPath(certifications))
  });
  const goal = `Dein Tagesziel sind ${dailySessionMinutesTarget} Minuten.`;
  if (minutes > MAX_DAILY_MINUTES) {
    return `Die Zeit reicht nicht mehr für alle Vokabeln und Fragearten. Übe gezielt, was dir schwerfällt. ${goal}`;
  }
  const need = (purpose) => `Dafür brauchst du etwa ${minutes} Minuten pro Tag: für alle Vokabeln, deine Wiederholungen und ${purpose}.`;
  return [
    ...(openPatternTasks && countdown.days < PATTERN_GOAL_MIN_DAYS
      ? [need("Aufgaben im Prüfungsstil"), "So kurz vor der Prüfung schaffst du nicht jede Frageart sechsmal. Übe gezielt die, die dir schwerfällt."]
      : [need("jede Frageart mindestens sechsmal"), "Alle Fragen musst du nicht sehen."]),
    goal
  ].join(" ");
}

/** Einmal einen Ordner wählen, danach sichert die App nach jeder Einheit und Prüfung selbst. */
function renderAutoBackup() {
  const info = el("p", { attrs: { role: "status" } });
  const actions = el("div", { class: "quiz-actions" });
  const button = (text, run) => el("button", {
    class: "secondary-btn",
    text,
    attrs: { type: "button" },
    on: {
      click: async () => {
        try {
          await run();
          refresh();
        } catch (error) {
          refresh();
          if (error.name !== "AbortError") info.textContent = "Dieser Ordner lässt sich nicht verwenden. Wähle bitte einen anderen.";
        }
        if (!actions.contains(document.activeElement)) actions.querySelector("button").focus();
      }
    }
  });

  function refresh() {
    const current = readAutoBackupStatus();
    const last = current?.at
      ? `Zuletzt gesichert: ${new Date(current.at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} Uhr.`
      : "Noch nicht gesichert.";
    info.textContent = !current
      ? "Wähle einmal einen Ordner, zum Beispiel in iCloud Drive. Danach sichert die App nach jeder Einheit und Prüfung von selbst."
      : [
        { ok: "", permission: "Der Browser braucht wieder deine Erlaubnis für den Ordner. Klicke auf „Jetzt sichern“.", error: "Die letzte Sicherung ist fehlgeschlagen. Prüfe, ob der Ordner noch vorhanden ist." }[current.state],
        last,
        current.keptAs ? `Im Ordner lag ein anderer Lernstand. Er ist als „${current.keptAs}“ erhalten.` : ""
      ].filter(Boolean).join(" ");
    actions.replaceChildren(...(current
      ? [
        button("Jetzt sichern", () => writeBackupNow({ ask: true })),
        button("Anderen Ordner auswählen", chooseBackupFolder),
        button("Automatik ausschalten", stopAutoBackup)
      ]
      : [button("Ordner auswählen", chooseBackupFolder)]));
  }

  refresh();
  return el("section", { class: "auto-backup", attrs: { "aria-labelledby": "auto-backup-title" } }, [
    el("h3", { text: "Automatische Sicherung", attrs: { id: "auto-backup-title" } }), info, actions
  ]);
}

const PATH_OPTIONS = [
  ["foundations", "Platform Foundations (empfohlen, Prüfung am Ende der Weiterbildung)"],
  ["administrator", "Für später: Platform Administrator (mit Foundations-Grundwissen)"],
  ["administrator-full", "Für später: Platform Administrator (inkl. Foundations)"]
];

function renderPathCard(ctx) {
  const pathCard = el("div", { class: "card" }, [el("h2", { text: "Lernpfad" })]);
  pathCard.appendChild(el("p", { class: "item-hint", text: "Bestimmt, welche Vokabeln und Übungen du bekommst, was das Glossar zuerst zeigt und welchem Wochenplan du folgst." }));
  const pathSelect = el("select", { attrs: { name: "certificationPath" } },
    PATH_OPTIONS.map(([value, text]) => offeredPaths.includes(value)
      ? el("option", { text, attrs: { value } })
      : el("option", { text: `${text} – Under construction`, attrs: { value, disabled: "" } })));
  pathSelect.value = state.settings.certificationPath;
  const pathStatus = el("p", { class: "item-hint settings-goal-status", attrs: { role: "status" } });
  const toDashBtn = el("button", {
    class: "secondary-btn",
    text: "Zu Heute",
    attrs: { type: "button", hidden: "" },
    on: { click: () => ctx.navigate("#/dashboard") }
  });
  pathSelect.addEventListener("change", () => {
    saveSettings({ certificationPath: pathSelect.value });
    pathStatus.textContent = "Lernpfad gespeichert.";
    toDashBtn.hidden = false;
  });
  pathCard.append(
    el("label", { class: "filter-field", attrs: { "data-tour": "path" } }, [el("span", { text: "Aktueller Lernpfad" }), pathSelect]),
    pathStatus,
    toDashBtn,
    el("p", {
      class: "item-hint",
      text: offeredPaths.length === 1
        ? "Die Administrator-Pfade sind vorübergehend abgeschaltet und werden überarbeitet. Gespeicherter Lernfortschritt bleibt erhalten."
        : "Dein Fortschritt bleibt beim Wechsel erhalten. Am Ende der Weiterbildung legst du die Foundations-Prüfung ab. " +
        "Die Administrator-Pfade sind für später gedacht und empfohlen, wenn du als Salesforce-Administrator arbeiten möchtest."
    })
  );
  return pathCard;
}
