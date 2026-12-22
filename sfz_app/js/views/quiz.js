// views/quiz.js — Frage-/Prüfungsmodus: freies Üben (mit Filtern), zeitlimitierte Mini-Prüfung und Vollprüfung.

import { state, refreshLearningData, domainMap, pathCertifications } from "../state.js";
import { EXAM_DRAFT, newSessionId, readDraft, writeDraft } from "../sessionDrafts.js";
import { markForReview, unmarkForReview, saveAnswers } from "../learning.js";
import { renderItem } from "../itemRenderer.js";
import { openExamEnglishModal } from "./examEnglish.js";
import { el, clear, shuffle, certLabel, disclaimerNote, focusContent, confirmDialog, createSessionChrome, icon, setMarkLabel } from "../utils.js";
import {
  MIN_EXAM_ITEMS,
  MINI_EXAM_COUNT,
  MINI_EXAM_SECONDS,
  aggregateExamAnswers,
  examConfig,
  examPassed,
  expandExamItems,
  fullExamPool,
  gradeExamEntries,
  isExamEligible,
  reviewPracticeItems,
  selectExamEntries,
  summarizeExamDomains
} from "../examSession.js";
import { allQuizItems, filterPool, summarizeQuizPools } from "../quizPools.js";

function optionLetter(idx) {
  return String.fromCharCode(65 + idx);
}

const FILTER_KEY_LABELS = {
  certification: "Zertifizierung",
  examDomainId: "Prüfungsthema",
  cefr: "Englisch-Niveau",
  format: "Format",
  difficulty: "Schwierigkeit",
  errorStatus: "Fehlerstatus"
};

const FILTER_VALUE_LABELS = {
  certification: { both: "Beide Pfade", foundations: "Foundations", administrator: "Administrator" },
  cefr: { both: "Beide", B1: "B1", B2: "B2" },
  format: {
    all: "Alle", vocabulary: "Vokabel im Kontext", definition: "Definitions-Matching",
    question: "Szenario-Frage", "readingPassage": "Reading-Passage (alle)",
    "readingPassage-single": "Reading-Passage (einteilig)", "readingPassage-multi": "Reading-Passage (mehrteilig)"
  },
  difficulty: { all: "Alle", easy: "Leicht", medium: "Mittel", hard: "Schwer" },
  errorStatus: { all: "Alle", wrong: "Nur zuletzt falsch", later: "Vorgemerkt", new: "Nur neue Inhalte" }
};

function filterValueLabel(key, value) {
  if (key === "examDomainId") return domainMap().get(value)?.name || value;
  return FILTER_VALUE_LABELS[key]?.[value] || value;
}

let activeExam;

function loadExamDraft(path) {
  const saved = readDraft(EXAM_DRAFT);
  if (saved?.path !== path || !Number.isFinite(saved.deadline) ||
      !Array.isArray(saved.examKeys) || !saved.examKeys.length) return null;
  return saved;
}

export function hasActiveExam() {
  return Boolean(activeExam);
}

export function confirmLeave() {
  return activeExam?.confirmAbandon();
}

export function leave() {
  activeExam?.stop();
}

export async function render(container, ctx) {
  clear(container);
  const setup = el("section");
  const setupTitle = el("h1", { text: "Üben & Testen" });
  const refBtn = el("button", {
    class: "secondary-btn compact-link-btn",
    text: "Leitfaden: Prüfungsenglisch",
    attrs: { type: "button" },
    on: { click: () => openExamEnglishModal(refBtn, "Zurück zu Üben & Testen") }
  });
  const headRow = el("div", { class: "view-header-row" }, [setupTitle, refBtn]);
  setup.appendChild(headRow);
  container.appendChild(setup);

  await refreshLearningData();
  if (ctx.signal.aborted) return;
  const activePath = state.settings.certificationPath;
  const certifications = pathCertifications(activePath);
  const queryParams = new URLSearchParams(location.hash.split("?")[1] || "");
  const requestedDomain = queryParams.get("domain");
  const validDomain = requestedDomain && domainMap().has(requestedDomain) ? requestedDomain : "all";
  const defaultFilters = {
    certification: activePath === "administrator-full" ? "both" : activePath,
    examDomainId: "all", cefr: "both", format: "all", difficulty: "all", errorStatus: "all"
  };
  const filters = { ...defaultFilters, examDomainId: validDomain };

  const freeMeta = el("p", { class: "mode-card-meta" });
  const freeBtn = el("button", {
    class: "primary-btn",
    text: "Gezielt üben starten",
    attrs: { type: "button", "aria-describedby": "mode-practice-feedback" }
  });
  const freeHint = el("p", { class: "mode-card-feedback", attrs: { id: "mode-practice-feedback" } });
  const freeFixBtn = el("button", { class: "secondary-btn mode-fix-btn", text: "Filter zurücksetzen", attrs: { type: "button", hidden: "" } });

  const examMeta = el("p", { class: "mode-card-meta" });
  const examBtn = el("button", {
    class: "secondary-btn",
    text: "Mini-Prüfung starten",
    attrs: { type: "button", "aria-describedby": "mode-exam-feedback" }
  });
  const examHint = el("p", { class: "mode-card-feedback", attrs: { id: "mode-exam-feedback" } });
  const examFixBtn = el("button", { class: "secondary-btn mode-fix-btn", attrs: { type: "button", hidden: "" } });

  const fullHint = el("p", { class: "mode-card-feedback", attrs: { id: "mode-full-feedback", hidden: "" } });
  const fullExamBtns = certifications.map((certification) => {
    return el("button", {
      class: "secondary-btn",
      text: `${certLabel(certification)} starten`,
      attrs: { type: "button", "aria-describedby": "mode-full-feedback" },
      on: { click: () => startFullExam(certification) }
    });
  });

  const modeGrid = el("div", { class: "mode-grid" }, [
    el("section", { class: "card mode-card", attrs: { "aria-labelledby": "mode-practice-title" } }, [
      el("h2", { text: "Gezielt üben", attrs: { id: "mode-practice-title" } }),
      el("p", {
        class: "mode-card-text",
        text: "Ohne Zeitdruck, mit Erklärung direkt nach jeder Antwort."
      }),
      freeMeta,
      freeBtn,
      freeHint,
      freeFixBtn
    ]),
    el("section", { class: "card mode-card", attrs: { "aria-labelledby": "mode-exam-title" } }, [
      el("h2", { text: "Mini-Prüfung", attrs: { id: "mode-exam-title" } }),
      el("p", {
        class: "mode-card-text",
        text: `${MINI_EXAM_COUNT} Fragen in ${MINI_EXAM_SECONDS / 60} Minuten, auf Englisch. Die Auflösung kommt am Ende.`
      }),
      examMeta,
      examBtn,
      examHint,
      examFixBtn
    ]),
    el("section", { class: "card mode-card", attrs: { "aria-labelledby": "mode-full-title" } }, [
      el("h2", { text: "Vollprüfung", attrs: { id: "mode-full-title" } }),
      el("p", {
        class: "mode-card-text",
        text: "So umfangreich wie die echte Prüfung, auf Englisch und mit allen Themen. Filter gelten hier nicht."
      }),
      ...certifications.map((certification) => {
        const { count, seconds } = examConfig(certification, state.content.exams);
        const prefix = certifications.length > 1 ? `${certLabel(certification)}: ` : "";
        return el("p", { class: "mode-card-meta", text: `${prefix}${count} Fragen in ${seconds / 60} Minuten` });
      }),
      ...fullExamBtns,
      fullHint
    ])
  ]);
  setup.appendChild(modeGrid);

  const filterCard = el("section", { class: "card quiz-filter-card", attrs: { "aria-labelledby": "quiz-filter-title" } });
  const filterCount = el("p", { class: "active-filter-count" });
  const activeChips = el("div", { class: "active-filter-chips" });
  filterCard.appendChild(el("div", { class: "card-head-row" }, [
    el("h2", { text: "Filter", attrs: { id: "quiz-filter-title" } }),
    filterCount
  ]));
  filterCard.appendChild(activeChips);
  filterCard.appendChild(el("p", {
    class: "filter-hint",
    text: "Englisch-Niveau: B1 Grundlagen, B2 komplexer."
  }));
  setup.appendChild(filterCard);

  function refreshFilterCount() {
    const activeKeys = Object.keys(defaultFilters).filter((key) => filters[key] !== defaultFilters[key]);
    filterCount.textContent = activeKeys.length === 0
      ? "Keine Filter aktiv"
      : `${activeKeys.length} Filter aktiv`;
    filterCount.classList.toggle("active-filter-count-on", activeKeys.length > 0);

    clear(activeChips);
    for (const key of activeKeys) {
      const chip = el("span", { class: "filter-chip" });
      chip.appendChild(el("span", { text: `${FILTER_KEY_LABELS[key]}: ${filterValueLabel(key, filters[key])}` }));
      const removeBtn = el("button", {
        class: "filter-chip-remove",
        attrs: { type: "button", "aria-label": `Filter ${FILTER_KEY_LABELS[key]} entfernen` }
      }, [icon("cross", { size: 14 })]);
      removeBtn.addEventListener("click", () => {
        filters[key] = defaultFilters[key];
        syncPresetChips();
        syncFiltersUI();
        updateCountStatus();
      });
      chip.appendChild(removeBtn);
      activeChips.appendChild(chip);
    }
    activeChips.hidden = activeKeys.length === 0;
  }

  const status = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });
  filterCard.appendChild(status);

  const presetRow = el("div", { class: "quiz-preset-row", attrs: { role: "group", "aria-label": "Schnellfilter" } });
  const formHost = el("details", { class: "quiz-filters" });
  if (validDomain !== "all") formHost.open = true;
  formHost.appendChild(el("summary", { text: "Filter anpassen (Thema, Format, Englisch-Niveau)" }));
  const fields = el("div");
  formHost.appendChild(fields);

  const savedExam = loadExamDraft(activePath);
  const pauseToSetup = () => ctx.navigate("#/quiz");
  const expired = savedExam && (savedExam.submitted || savedExam.deadline <= Date.now());
  const savedLabel = examConfig(savedExam?.type, state.content.exams).label;
  let hasRunningDraft = Boolean(savedExam && !expired);
  let currentExamFixPatch = null;

  const presets = [
    { label: "Alle Übungen", patch: { ...defaultFilters } },
    { label: "Fehler wiederholen", patch: { ...defaultFilters, errorStatus: "wrong" } },
    { label: "Vorgemerkt", patch: { ...defaultFilters, errorStatus: "later" } },
    { label: "B2-Fokus", patch: { ...defaultFilters, cefr: "B2" } }
  ];
  let activePresetIdx = validDomain === "all" ? 0 : -1;
  let presetChips = [];

  function syncPresetChips() {
    activePresetIdx = presets.findIndex(({ patch }) =>
      Object.keys(defaultFilters).every((key) => filters[key] === patch[key])
    );
    presetChips.forEach((c, i) => {
      c.classList.toggle("confidence-selected", i === activePresetIdx);
      c.setAttribute("aria-pressed", String(i === activePresetIdx));
    });
  }

  function updateCountStatus(customStatus = "") {
    const summary = summarizeQuizPools(allQuizItems(), filters, domainMap(), { defaultFilters });
    status.textContent = customStatus;
    refreshFilterCount();

    freeMeta.textContent = `${summary.practiceCount} Aufgabe${summary.practiceCount === 1 ? "" : "n"} verfügbar`;
    freeBtn.disabled = summary.practiceCount === 0;
    freeBtn.textContent = summary.practiceCount > 0
      ? "Gezielt üben starten"
      : "Keine passenden Aufgaben";
    freeHint.hidden = summary.practiceCount > 0;
    freeHint.textContent = summary.practiceCount > 0 ? "" : "Keine Aufgabe passt zum aktuellen Filter.";
    freeFixBtn.hidden = summary.practiceCount > 0;

    for (const button of fullExamBtns) button.disabled = hasRunningDraft;
    fullHint.hidden = !hasRunningDraft;
    fullHint.textContent = hasRunningDraft
      ? "Setze die laufende Prüfung oben fort oder verwirf sie für einen neuen Versuch."
      : "";

    if (hasRunningDraft) {
      examMeta.textContent = `Aktuell läuft noch eine unterbrochene ${savedLabel}.`;
      examBtn.disabled = true;
      examBtn.textContent = "Prüfung läuft bereits";
      examHint.hidden = false;
      examHint.textContent = "Setze die laufende Prüfung oben fort oder verwirf sie für einen neuen Versuch.";
      examFixBtn.hidden = true;
      currentExamFixPatch = null;
      return summary;
    }

    if (!summary.examRunnable) {
      examMeta.textContent = `Prüfungsfähige Fragen im Filter: ${summary.examEligibleCount} (mind. ${MIN_EXAM_ITEMS} nötig)`;
      examBtn.disabled = true;
      examBtn.textContent = "Mini-Prüfung nicht verfügbar";
      examHint.hidden = false;
      examHint.textContent = summary.examReason;
      currentExamFixPatch = summary.examFix?.patch || null;
      examFixBtn.hidden = !summary.examFix;
      if (summary.examFix) examFixBtn.textContent = summary.examFix.label;
    } else {
      const count = summary.examQuestionCount;
      const qLabel = `${count} Frage${count === 1 ? "" : "n"}`;
      examMeta.textContent = `${qLabel}, gezogen aus ${summary.examEligibleCount}`;
      examBtn.disabled = false;
      examBtn.textContent = "Mini-Prüfung starten";
      examHint.hidden = true;
      examHint.textContent = "";
      examFixBtn.hidden = true;
      currentExamFixPatch = null;
    }
    return summary;
  }

  const syncFiltersUI = renderFilterForm(fields, filters, defaultFilters, activePath, certifications, () => {
    syncPresetChips();
    updateCountStatus();
  });

  function applyFilterPatch(patch) {
    Object.assign(filters, patch);
    syncPresetChips();
    syncFiltersUI();
    return updateCountStatus();
  }

  freeFixBtn.addEventListener("click", () => {
    const summary = applyFilterPatch(defaultFilters);
    status.textContent = `Filter zurückgesetzt: ${summary.practiceCount} Aufgaben für Gezielt üben verfügbar.`;
    if (!freeBtn.disabled) freeBtn.focus();
  });
  examFixBtn.addEventListener("click", () => {
    if (!currentExamFixPatch) return;
    const summary = applyFilterPatch(currentExamFixPatch);
    if (summary.examRunnable) {
      const qLabel = summary.examHasMultiPart ? `mindestens ${summary.examQuestionCount}` : String(summary.examQuestionCount);
      status.textContent = `Filter angepasst: ${qLabel} Fragen für die Mini-Prüfung verfügbar.`;
    }
    if (!examBtn.disabled) examBtn.focus();
    else status.focus?.();
  });

  presetChips = presets.map(({ label, patch }, idx) => {
    const chip = el("button", {
      class: `secondary-btn quiz-preset-chip${idx === activePresetIdx ? " confidence-selected" : ""}`,
      text: label,
      attrs: { type: "button", "aria-pressed": String(idx === activePresetIdx) }
    });
    chip.addEventListener("click", () => applyFilterPatch(patch));
    presetRow.appendChild(chip);
    return chip;
  });
  filterCard.appendChild(presetRow);
  filterCard.appendChild(formHost);
  fields.addEventListener("change", () => {
    syncPresetChips();
    updateCountStatus();
  });
  updateCountStatus();

  const runHost = el("div");
  container.appendChild(runHost);

  if (hasRunningDraft) {
    const resumeInfo = el("p");
    const resumeBanner = el("div", { class: "card studio-celebration-card" }, [
      el("h2", { text: `Laufende ${savedLabel} gefunden` }),
      resumeInfo,
      el("div", { class: "quiz-actions" }, [
        el("button", {
          class: "primary-btn",
          text: "Prüfung fortsetzen",
          attrs: { type: "button" },
          on: {
            click: () => {
              clearInterval(resumeTimer);
              const latest = loadExamDraft(activePath);
              resumeBanner.remove();
              hasRunningDraft = false;
              updateCountStatus();
              if (!latest || latest.deadline !== savedExam.deadline || latest.sessionId !== savedExam.sessionId) {
                showSetup("Dieser Prüfungsentwurf ist nicht mehr verfügbar.");
                return;
              }
              setup.hidden = true;
              startExam(runHost, [], showSetup, pauseToSetup, latest, ctx.navigate);
            }
          }
        }),
        el("button", {
          class: "secondary-btn",
          text: "Verwerfen",
          attrs: { type: "button" },
          on: {
            click: async () => {
              const answeredCount = savedExam.answers?.length || 0;
              const confirmMsg = answeredCount > 0
                ? `Diesen unterbrochenen Versuch verwerfen? ${answeredCount} von ${savedExam.examKeys.length} gespeicherten Antworten gehen dabei verloren.`
                : "Diesen unterbrochenen Prüfungsversuch verwerfen?";
              const confirmed = await confirmDialog(confirmMsg, {
                cancelText: "Weiterprüfen",
                confirmText: "Versuch verwerfen",
                danger: true,
                signal: ctx.signal
              });
              if (!confirmed || ctx.signal.aborted || !resumeBanner.isConnected) return;
              clearInterval(resumeTimer);
              const latest = loadExamDraft(activePath);
              if (latest?.deadline === savedExam.deadline && latest.sessionId === savedExam.sessionId &&
                  !writeDraft(EXAM_DRAFT, null)) {
                status.textContent = "Der Prüfungsentwurf konnte nicht gelöscht werden.";
                return;
              }
              resumeBanner.remove();
              hasRunningDraft = false;
              showSetup("Prüfungsentwurf verworfen.");
            }
          }
        })
      ])
    ]);
    const updateResumeTime = () => {
      const remainingSec = Math.max(0, Math.ceil((savedExam.deadline - Date.now()) / 1000));
      if (remainingSec <= 0) {
        clearInterval(resumeTimer);
        resumeBanner.remove();
        hasRunningDraft = false;
        setup.hidden = true;
        startExam(runHost, [], showSetup, pauseToSetup, savedExam, ctx.navigate);
        return;
      }
      const mins = Math.floor(remainingSec / 60);
      const secs = String(remainingSec % 60).padStart(2, "0");
      resumeInfo.textContent = `Die Prüfungszeit läuft weiter: aktuell noch ${mins}:${secs} Min. Restzeit · ${savedExam.answers?.length || 0} von ${savedExam.examKeys.length} Fragen beantwortet.`;
    };
    updateResumeTime();
    const resumeTimer = setInterval(updateResumeTime, 1000);
    ctx.signal.addEventListener("abort", () => clearInterval(resumeTimer), { once: true });
    setup.insertBefore(resumeBanner, modeGrid);
  }

  function showSetup(message = "") {
    runHost.replaceChildren();
    setup.hidden = false;
    updateCountStatus(message);
    focusContent(setupTitle, { page: true });
  }

  freeBtn.addEventListener("click", () => {
    const pool = filterPool(allQuizItems(), filters);
    if (!pool.length) {
      updateCountStatus("Keine passenden Übungen. Passe die Filter an.");
      formHost.open = true;
      return;
    }
    setup.hidden = true;
    startFreePractice(runHost, shuffle(pool), showSetup);
  });

  examBtn.addEventListener("click", () => {
    const pool = filterPool(allQuizItems().filter(isExamEligible), filters);
    if (expandExamItems(pool).length < MIN_EXAM_ITEMS) {
      updateCountStatus(`Für eine Mini-Prüfung brauchst du mindestens ${MIN_EXAM_ITEMS} Szenariofragen oder Reading-Teilfragen.`);
      formHost.open = true;
      return;
    }
    const isFiltered = Object.keys(defaultFilters).some((key) => filters[key] !== defaultFilters[key]);
    setup.hidden = true;
    startExam(runHost, selectExamEntries(pool, domainMap(), MINI_EXAM_COUNT), showSetup, pauseToSetup, null, ctx.navigate, { isFiltered });
  });

  function startFullExam(certification) {
    const { count } = examConfig(certification, state.content.exams);
    const entries = selectExamEntries(fullExamPool(allQuizItems(), certification), domainMap(), count);
    setup.hidden = true;
    startExam(runHost, entries, showSetup, pauseToSetup, null, ctx.navigate, { type: certification });
  }

  if (expired) {
    setup.hidden = true;
    startExam(runHost, [], showSetup, pauseToSetup, savedExam, ctx.navigate);
  }
}

// ---------- Filterformular ----------

function renderFilterForm(host, filters, defaultFilters, activePath, certifications, onReset) {
  clear(host);
  // Domain-Auswahl nur mit Domains des aktiven Lernpfads bestücken (bei administrator-full: beide Domain-Sets).
  const domains = [...domainMap().values()].filter((d) => certifications.includes(d.certification));
  const hasMultiPartPassages = state.content.readingPassages.some((p) => (p.questions?.length || 0) > 1);
  const formatOptions = [
    ["all", "Alle"],
    ["vocabulary", "Vokabel im Kontext"],
    ["definition", "Definitions-Matching"],
    ["question", "Szenario-Frage"],
    ["readingPassage", "Reading-Passage (alle)"],
    ...(hasMultiPartPassages
      ? [
          ["readingPassage-single", "Reading-Passage (einteilig)"],
          ["readingPassage-multi", "Reading-Passage (mehrteilig)"]
        ]
      : [])
  ];
  const selects = [];

  const row1 = el("div", { class: "filter-row" });
  const domField = selectField("Prüfungsthema", filters, "examDomainId", [
    ["all", "Alle"], ...domains.map((d) => [d.id, `${d.name} (${certLabel(d.certification)})`])
  ]);
  selects.push({ key: "examDomainId", el: domField.querySelector("select") });
  row1.appendChild(domField);

  const fmtField = selectField("Übungsformat", filters, "format", formatOptions);
  selects.push({ key: "format", el: fmtField.querySelector("select") });
  row1.appendChild(fmtField);

  const errField = selectField("Fehlerstatus", filters, "errorStatus", [
    ["all", "Alle"], ["wrong", "Nur zuletzt falsch"], ["later", "Nur vorgemerkte"], ["new", "Nur neue Inhalte"]
  ]);
  selects.push({ key: "errorStatus", el: errField.querySelector("select") });
  row1.appendChild(errField);
  host.appendChild(row1);

  const secondaryDetails = el("details", { class: "quiz-filters-secondary" });
  secondaryDetails.appendChild(el("summary", { text: "Weitere Filter (Zertifizierung, Englisch-Niveau, Schwierigkeit)" }));
  const row2 = el("div", { class: "filter-row" });
  if (activePath === "administrator-full") {
    const f = selectField("Zertifizierung", filters, "certification", [
      ["both", "Beide Pfade"], ["foundations", "Nur Foundations"], ["administrator", "Nur Administrator"]
    ]);
    selects.push({ key: "certification", el: f.querySelector("select") });
    row2.appendChild(f);
  }
  const cefrField = selectField("Englisch-Niveau", filters, "cefr", [
    ["both", "Beide"], ["B1", "B1"], ["B2", "B2"]
  ]);
  selects.push({ key: "cefr", el: cefrField.querySelector("select") });
  row2.appendChild(cefrField);

  const diffField = selectField("Schwierigkeit", filters, "difficulty", [
    ["all", "Alle"], ["easy", "Leicht"], ["medium", "Mittel"], ["hard", "Schwer"]
  ]);
  selects.push({ key: "difficulty", el: diffField.querySelector("select") });
  row2.appendChild(diffField);
  secondaryDetails.appendChild(row2);
  host.appendChild(secondaryDetails);

  function syncSelects() {
    for (const s of selects) s.el.value = filters[s.key];
  }

  const resetBtn = el("button", {
    class: "secondary-btn",
    text: "Filter zurücksetzen",
    attrs: { type: "button" },
    on: {
      click: () => {
        Object.assign(filters, defaultFilters);
        syncSelects();
        onReset?.();
      }
    }
  });
  host.appendChild(el("div", { class: "filter-actions-row" }, [resetBtn]));
  return syncSelects;
}

function selectField(label, filters, key, options) {
  const wrap = el("label", { class: "filter-field" });
  wrap.appendChild(el("span", { text: label }));
  const select = el("select", { attrs: { name: key } });
  options.forEach(([value, text]) => {
    const opt = el("option", { text, attrs: { value } });
    select.appendChild(opt);
  });
  select.value = filters[key];
  select.addEventListener("change", () => (filters[key] = select.value));
  wrap.appendChild(select);
  return wrap;
}

// ---------- Freies Üben ----------

function startFreePractice(runHost, pool, showSetup, title = "Gezielt üben") {
  const host = el("div");
  runHost.replaceChildren(host);
  let index = 0;
  const stats = { total: 0, correct: 0 };
  const status = el("p", { attrs: { role: "status" } });

  const chrome = createSessionChrome({
    onOpenRef: (btn) => openExamEnglishModal(btn, "Zurück zur Übung")
  });
  const itemHost = el("div");
  const toolbar = el("div", { class: "quiz-toolbar session-toolbar-bottom" });
  const stopBtn = el("button", { class: "secondary-btn", text: "Beenden", attrs: { type: "button" } });
  const laterBtn = el("button", {
    class: "secondary-btn",
    text: "Vormerken",
    attrs: { type: "button", "aria-pressed": "false" }
  });
  toolbar.appendChild(laterBtn);
  toolbar.appendChild(stopBtn);

  const heading = el("h1", { text: title });
  host.append(heading, chrome.statusBar, chrome.sessionTrack, itemHost, toolbar, status);

  stopBtn.addEventListener("click", showFreeResult);

  function showFreeResult() {
    clear(host);
    const resultHeading = el("h1", { text: "Übung beendet" });
    const pct = stats.total ? Math.round((stats.correct / stats.total) * 100) : 0;
    const summaryCard = el("div", { class: "card studio-celebration-card" }, [
      el("p", {
        class: "big-number",
        text: `${stats.correct} / ${stats.total}`,
        attrs: { "aria-label": `${stats.correct} von ${stats.total} richtig` }
      }),
      el("p", { text: `Trefferquote: ${pct} %` })
    ]);
    const back = el("button", {
      class: "primary-btn", text: "Zur Übungsauswahl",
      attrs: { type: "button" }, on: { click: () => showSetup() }
    });
    host.append(resultHeading, summaryCard, back);
    focusContent(resultHeading, { page: true });
  }

  async function step() {
    if (index >= pool.length) {
      showFreeResult();
      return;
    }
    chrome.update(`Frage ${index + 1} von ${pool.length}`, ((index + 1) / pool.length) * 100);
    const current = pool[index];
    status.textContent = "";
    status.setAttribute("role", "status");
    const updateLaterButton = (marked) => {
      setMarkLabel(laterBtn, marked);
      laterBtn.setAttribute("aria-pressed", String(marked));
    };
    updateLaterButton(state.progressByContentId.get(current.content.id)?.flag === "later");
    laterBtn.onclick = async () => {
      laterBtn.disabled = true;
      try {
        const currentlyMarked = state.progressByContentId.get(current.content.id)?.flag === "later";
        if (currentlyMarked) await unmarkForReview(current);
        else await markForReview(current);
        if (pool[index] === current) {
          const markedNow = state.progressByContentId.get(current.content.id)?.flag === "later";
          updateLaterButton(markedNow);
          status.setAttribute("role", "status");
          status.textContent = markedNow ? "Für die Lerneinheit vorgemerkt." : "Vormerkung entfernt.";
        }
      } catch {
        if (pool[index] === current) {
          status.setAttribute("role", "alert");
          status.textContent = "Die Markierung konnte nicht gespeichert werden.";
        }
      } finally {
        laterBtn.disabled = false;
      }
    };
    renderItem(itemHost, current, {
      onAnswered: async (result) => {
        try {
          await saveAnswers([{ item: current, result, mode: "practice" }]);
        } catch {
          status.textContent = "Die Antwort konnte nicht gespeichert werden. Starte das freie Üben erneut.";
          focusContent(status);
          return;
        }
        stats.total += 1;
        stats.correct += result.correct ? 1 : 0;
        index += 1;
        await step();
        window.scrollTo(0, 0);
      }
    });
  }

  step();
  focusContent(heading, { page: true });
}

// ---------- Mini-Prüfung und Vollprüfung ----------

function startExam(runHost, entries, showSetup, pauseToSetup, savedExam = null, navigate = (hash) => { location.hash = hash; }, { isFiltered = false, type = "mini" } = {}) {
  const exam = examConfig(savedExam ? savedExam.type : type, state.content.exams);
  const host = el("section", { class: "exam-run" });
  runHost.replaceChildren(host);
  const examIsFiltered = savedExam ? Boolean(savedExam.isFiltered) : Boolean(isFiltered);
  let examQuestions;
  if (savedExam) {
    const allExpanded = expandExamItems(allQuizItems().filter(isExamEligible));
    const byKey = new Map();
    for (const entry of allExpanded) {
      byKey.set(entry.key, entry);
      // Alte Entwürfe speicherten Passagenteilfragen über den Array-Index (`passage#0`).
      if (entry.legacyKey && entry.legacyKey !== entry.key) byKey.set(entry.legacyKey, entry);
    }
    examQuestions = savedExam.examKeys.map((k) => byKey.get(k));
  } else {
    examQuestions = entries;
  }
  if (!examQuestions.length || examQuestions.some((entry) => !entry)) {
    writeDraft(EXAM_DRAFT, null);
    showSetup(`Die gespeicherte ${exam.label} konnte nicht wiederhergestellt werden.`);
    return;
  }
  const optionsByKey = new Map(examQuestions.map(({ key, q }) => [key, new Set(q.options.map((option) => option.id))]));
  // Anzeige-Reihenfolge der Optionen pro Frage: einmal pro Versuch gemischt und im Entwurf
  // persistiert, damit eine Fortsetzung dieselbe Reihenfolge zeigt. Verhindert Positionslernen.
  const optionOrderByKey = new Map();
  for (const { key, q } of examQuestions) {
    const ids = q.options.map((option) => option.id);
    const savedOrder = savedExam?.optionOrders?.[key];
    const valid = Array.isArray(savedOrder) && savedOrder.length === ids.length &&
      new Set(savedOrder).size === ids.length && savedOrder.every((id) => ids.includes(id));
    optionOrderByKey.set(key, valid ? savedOrder : shuffle(ids));
  }
  const answers = new Map();
  for (const entry of Array.isArray(savedExam?.answers) ? savedExam.answers : []) {
    if (!Array.isArray(entry)) continue;
    const [key, ids] = entry;
    if (!optionsByKey.has(key) || !Array.isArray(ids)) continue;
    const selected = ids.filter((id) => optionsByKey.get(key).has(id));
    if (selected.length) answers.set(key, new Set(selected));
  }
  const timeByKey = new Map(
    (Array.isArray(savedExam?.timeByKey) ? savedExam.timeByKey : [])
      .filter((entry) => Array.isArray(entry) && optionsByKey.has(entry[0]) && Number.isFinite(entry[1]) && entry[1] >= 0)
  );
  const sessionId = savedExam?.sessionId ?? newSessionId();
  const ownerId = newSessionId();
  let lastStoredRevision = savedExam?.revision ?? 0;
  let initialized = false;
  let superseded = false;
  const deadline = savedExam ? savedExam.deadline : Date.now() + exam.seconds * 1000;
  let current = savedExam && Number.isInteger(savedExam.current)
    ? Math.max(0, Math.min(examQuestions.length - 1, savedExam.current))
    : 0;
  let activeSince = performance.now();
  let hidden = document.hidden;
  let currentKey = examQuestions[current]?.key ?? null;
  let timerHandle;
  let pendingConfirmation;
  let lastTimerText = "";

  const draftStatus = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });

  function isOutdated() {
    const latest = readDraft(EXAM_DRAFT);
    if (!initialized) {
      if (!savedExam) return false;
      // Ältere Entwürfe erhalten ihre ID erst beim ersten Schreiben durch diesen Tab.
      return !latest || latest.sessionId !== savedExam.sessionId ||
        Boolean(latest.submitted) !== Boolean(savedExam.submitted) ||
        (latest.revision ?? 0) !== lastStoredRevision;
    }
    return !latest || latest.sessionId !== sessionId || Boolean(latest.submitted) ||
      latest.ownerId !== ownerId || (latest.revision ?? 0) !== lastStoredRevision;
  }

  function handleSuperseded() {
    if (superseded) return;
    superseded = true;
    stop();
    if (!host.isConnected) return;
    const msg = el("p", {
      attrs: { role: "alert" },
      text: `Diese ${exam.label} wird bereits in einem anderen Tab fortgesetzt oder wurde abgegeben. Dieser Tab wurde angehalten, damit keine Antworten verloren gehen.`
    });
    const reloadBtn = el("button", {
      class: "primary-btn",
      text: "Aktuellen Stand öffnen",
      attrs: { type: "button" },
      on: { click: () => pauseToSetup() }
    });
    host.replaceChildren(el("h1", { text: exam.label }), msg, reloadBtn);
    focusContent(msg, { page: true });
  }

  function persistExamState(submitted = null) {
    if (superseded || isOutdated()) {
      draftStatus.textContent = "Der Prüfungsentwurf ist in diesem Tab nicht mehr aktuell.";
      return false;
    }
    const nextRevision = lastStoredRevision + 1;
    const stored = writeDraft(EXAM_DRAFT, {
      type: exam.type,
      path: state.settings.certificationPath,
      sessionId,
      ownerId,
      revision: nextRevision,
      submitted,
      isFiltered: examIsFiltered,
      deadline,
      current,
      examKeys: examQuestions.map((entry) => entry.key),
      optionOrders: Object.fromEntries(optionOrderByKey),
      answers: [...answers.entries()].map(([k, set]) => [k, [...set]]),
      timeByKey: [...timeByKey.entries()]
    });
    if (stored) {
      lastStoredRevision = nextRevision;
      initialized = true;
    }
    draftStatus.textContent = stored ? "" : "Der Prüfungsentwurf konnte nicht gespeichert werden.";
    return stored;
  }

  const title = el("h1", { text: exam.label });
  const timer = el("p", { class: "quiz-timer", attrs: { role: "timer" } });
  const answerCount = el("p", { class: "exam-stat-answered", attrs: { role: "status" } });
  const stats = el("div", { class: "exam-stats" }, [answerCount, timer]);
  const qHost = el("div");
  const prev = el("button", { class: "secondary-btn", attrs: { type: "button" } }, [
    el("kbd", { class: "keycap", text: "←", attrs: { "aria-hidden": "true" } }),
    document.createTextNode(" Zurück")
  ]);
  const next = el("button", { class: "secondary-btn", attrs: { type: "button" } }, [
    document.createTextNode("Weiter "),
    el("kbd", { class: "keycap", text: "→", attrs: { "aria-hidden": "true" } })
  ]);
  const actions = el("div", { class: "exam-actions" });
  const submitBtn = el("button", { class: "primary-btn", text: "Abgeben", attrs: { type: "button" } });
  const cancelBtn = el("button", { class: "exam-cancel-btn", text: "Prüfung abbrechen", attrs: { type: "button" } });
  const pauseBtn = el("button", {
    class: "secondary-btn",
    text: "Unterbrechen (Zeit läuft weiter)",
    attrs: { type: "button", "aria-describedby": "exam-pause-hint" }
  });
  const pauseHint = el("p", {
    class: "item-hint exam-pause-hint",
    text: "Beim Unterbrechen bleiben deine Antworten gespeichert, die Prüfungszeit läuft aber im Hintergrund weiter.",
    attrs: { id: "exam-pause-hint" }
  });
  actions.append(submitBtn, pauseBtn, cancelBtn);

  const jumpSummary = el("summary", {
    class: "exam-jump-summary",
    text: "Fragenübersicht"
  });
  const jumpList = el("div", { class: "exam-jump-list" });
  const jumpDetails = el("details", { class: "exam-jump-details" }, [jumpSummary, jumpList]);
  const jump = el("nav", { class: "exam-jump", attrs: { "aria-label": "Fragenübersicht" } }, [jumpDetails]);
  const questionButtons = examQuestions.map((_, index) => {
    const button = el("button", { class: "secondary-btn", text: String(index + 1), attrs: { type: "button" } });
    button.addEventListener("click", () => goTo(index));
    jumpList.appendChild(button);
    return button;
  });
  const navigation = el("div", { class: "quiz-nav exam-nav-bar" }, [prev, next]);
  host.append(title, stats, qHost, navigation, jump, disclaimerNote(), actions, pauseHint, draftStatus);

  function onExamKeydown(ev) {
    if (activeExam !== attempt || !host.isConnected || pendingConfirmation || document.querySelector("dialog[open]")) return;
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const onOptionInput = ev.target.matches(".fall-option-input");
    if (/^[1-9]$/.test(ev.key) && qHost.contains(ev.target)) {
      const input = qHost.querySelectorAll(".fall-option-input")[Number(ev.key) - 1];
      if (input && !input.disabled) {
        ev.preventDefault();
        input.click();
      }
    } else if (ev.key === "ArrowLeft" && !onOptionInput && !prev.disabled) {
      ev.preventDefault();
      prev.click();
    } else if (ev.key === "ArrowRight" && !onOptionInput && !next.disabled) {
      ev.preventDefault();
      next.click();
    }
  }

  function onStorageChange(ev) {
    if (ev.key === EXAM_DRAFT && activeExam === attempt && isOutdated()) {
      handleSuperseded();
    }
  }

  const attempt = { stop, confirmAbandon };
  activeExam = attempt;
  window.addEventListener("pagehide", saveBeforeLeaving);
  window.addEventListener("storage", onStorageChange);
  document.addEventListener("visibilitychange", onVisibilityChange);
  host.addEventListener("keydown", onExamKeydown);

  function saveBeforeLeaving() {
    if (superseded || isOutdated()) return false;
    recordElapsed();
    return persistExamState();
  }

  function onVisibilityChange() {
    if (document.hidden) {
      hidden = true;
    } else if (hidden) {
      hidden = false;
      activeSince = performance.now();
    }
  }

  function stop() {
    clearInterval(timerHandle);
    pendingConfirmation?.abort();
    window.removeEventListener("pagehide", saveBeforeLeaving);
    window.removeEventListener("storage", onStorageChange);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    host.removeEventListener("keydown", onExamKeydown);
    if (activeExam === attempt) activeExam = null;
  }

  async function ask(message, options) {
    if (pendingConfirmation || activeExam !== attempt) return false;
    const controller = new AbortController();
    pendingConfirmation = controller;
    const confirmed = await confirmDialog(message, { ...options, signal: controller.signal });
    pendingConfirmation = null;
    if (activeExam !== attempt) return false;
    if (Date.now() >= deadline) {
      submit(true);
      return false;
    }
    return confirmed;
  }

  async function confirmAbandon() {
    const confirmed = await ask("Die Prüfung läuft noch. Wenn du sie verlässt, wird dieser Versuch verworfen.", {
      cancelText: "Weiterprüfen", confirmText: "Versuch verwerfen", danger: true
    });
    if (!confirmed) return false;
    if (isOutdated()) return true;
    if (writeDraft(EXAM_DRAFT, null)) return true;
    draftStatus.textContent = "Der Prüfungsentwurf konnte nicht gelöscht werden.";
    return false;
  }

  function updateTimer() {
    if (!host.isConnected) {
      stop();
      return;
    }
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    const nextText = `Restzeit ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    if (nextText !== lastTimerText) {
      lastTimerText = nextText;
      timer.textContent = nextText;
    }
    if (!seconds) submit(true);
  }

  function recordElapsed() {
    if (currentKey == null) return;
    // Nur aktive Zeit zählen: im Hintergrund verbrachte Zeit gehört nicht zur Antwortzeit.
    const elapsed = hidden ? 0 : Math.max(0, performance.now() - activeSince);
    timeByKey.set(currentKey, (timeByKey.get(currentKey) || 0) + elapsed);
    activeSince = performance.now();
  }

  function refreshStatus() {
    answerCount.textContent = `${answers.size} von ${examQuestions.length} beantwortet`;
    for (const [index, button] of questionButtons.entries()) {
      const answered = answers.has(examQuestions[index].key);
      button.setAttribute("aria-label", `Frage ${index + 1}, ${answered ? "beantwortet" : "offen"}`);
      button.classList.toggle("exam-jump-answered", answered);
      if (index === current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
  }

  function goTo(index, moveFocus = true) {
    if (activeExam !== attempt) return;
    if (moveFocus) recordElapsed();
    current = index;
    const { key, q } = examQuestions[current];
    currentKey = key;
    activeSince = performance.now();
    const selected = answers.get(key) || new Set();
    const card = el("div", { class: "item-card fallakte exam-question" });
    const heading = el("h2", { class: "fallakte-step exam-question-heading", text: `Frage ${current + 1} von ${examQuestions.length}` });
    const domain = domainMap().get(q.source?.examDomainId || q.examDomainId);
    const metaLabel = [domain?.name, q.source?.cefr || q.cefr ? `Englisch ${q.source?.cefr || q.cefr}` : ""].filter(Boolean).join(" · ");
    card.appendChild(el("header", { class: "fallakte-head" }, [
      heading,
      metaLabel ? el("p", { class: "fallakte-source", text: metaLabel }) : null
    ]));
    const brief = el("div", { class: "fallakte-brief" }, [
      q.scenario ? el("p", { class: "item-scenario", text: q.scenario, attrs: { lang: "en" } }) : null,
      el("p", { class: "fallakte-question", text: q.questionText || q.text, attrs: { lang: "en" } })
    ]);
    const response = el("div", { class: "fallakte-response" });
    const multi = q.type === "multiple-select";
    if (multi) response.appendChild(el("p", { class: "item-hint", text: "Wähle alle zutreffenden Antworten." }));

    const instanceName = `exam-q-${current}`;
    const fieldset = el("fieldset", { class: "fall-options" }, [
      el("legend", { class: "visually-hidden", text: "Antwort auswählen" })
    ]);
    const optionById = new Map(q.options.map((option) => [option.id, option]));
    const orderedOptions = (optionOrderByKey.get(key) || q.options.map((option) => option.id))
      .map((id) => optionById.get(id)).filter(Boolean);
    orderedOptions.forEach((option, idx) => {
      const input = el("input", {
        class: multi ? "fall-option-input fall-option-checkbox" : "fall-option-input",
        attrs: { type: multi ? "checkbox" : "radio", name: instanceName, value: option.id }
      });
      input.checked = selected.has(option.id);
      input.addEventListener("change", () => {
        if (activeExam !== attempt || Date.now() >= deadline) {
          updateTimer();
          return;
        }
        if (isOutdated()) {
          handleSuperseded();
          return;
        }
        const wasSelected = selected.has(option.id);
        if (!multi) selected.clear();
        if (multi && wasSelected) selected.delete(option.id);
        else selected.add(option.id);
        if (selected.size) answers.set(key, selected);
        else answers.delete(key);
        refreshStatus();
        if (!persistExamState() && isOutdated()) handleSuperseded();
      });
      fieldset.appendChild(el("label", {
        class: "fall-option",
        attrs: { "data-opt-id": option.id }
      }, [
        input,
        el("span", { class: "fall-option-letter", text: optionLetter(idx), attrs: { "aria-hidden": "true" } }),
        el("span", { class: "fall-option-text", text: option.text, attrs: { lang: "en" } })
      ]));
    });
    response.appendChild(fieldset);
    card.appendChild(el("div", { class: "fallakte-layout" }, [brief, response]));
    qHost.replaceChildren(card);
    const isLast = current === examQuestions.length - 1;
    prev.disabled = current === 0;
    next.disabled = isLast;
    next.className = isLast ? "secondary-btn" : "primary-btn";
    submitBtn.className = isLast ? "primary-btn" : "secondary-btn";
    navigation.classList.toggle("exam-nav-sticky", !isLast);
    refreshStatus();
    if (!persistExamState() && isOutdated()) {
      handleSuperseded();
      return;
    }
    if (moveFocus) focusContent(heading);
  }

  async function submit(expired = false) {
    if (activeExam !== attempt || !host.isConnected) return;
    if (isOutdated()) {
      stop();
      pauseToSetup();
      return;
    }
    if (!savedExam?.submitted && !(savedExam?.deadline <= Date.now() && !initialized)) recordElapsed();
    const stored = persistExamState(expired ? "expired" : "manual");
    stop();
    const calculating = el("p", { attrs: { role: "status" }, text: `${exam.label} wird ausgewertet…` });
    host.replaceChildren(calculating);
    focusContent(calculating, { page: true });

    const graded = gradeExamEntries(examQuestions, answers);
    const answered = graded.filter(({ selected }) => selected.size);
    const wrong = answered.filter(({ correct }) => !correct);
    const open = graded.filter(({ selected }) => !selected.size);
    const correctCount = answered.length - wrong.length;
    let saveError = false;

    const aggregated = aggregateExamAnswers(graded, timeByKey);
    try {
      if (aggregated.length) {
        await saveAnswers(aggregated.map(({ item, correct, responseTimeMs, partial, answeredSubquestions, totalSubquestions }) => ({
          item,
          result: { correct, responseTimeMs, partial, answeredSubquestions, totalSubquestions },
          mode: "exam"
        })), `exam:${sessionId}`);
      }
    } catch {
      saveError = true;
    }
    if (!saveError && readDraft(EXAM_DRAFT)?.sessionId === sessionId) writeDraft(EXAM_DRAFT, null);
    if (!host.isConnected) return;

    const pct = graded.length ? Math.round((correctCount / graded.length) * 100) : 0;
    const resultTitle = el("h1", { text: expired ? "Zeit abgelaufen: Ergebnisse" : `${exam.label} ausgewertet` });

    // 1) Ergebnis
    const scoreCard = el("section", { class: "card studio-celebration-card exam-result-section" }, [
      el("p", {
        class: "big-number",
        text: `${correctCount} von ${graded.length}`,
        attrs: { "aria-label": `${correctCount} von ${graded.length} richtig` }
      }),
      el("p", { text: `Prüfungsergebnis · alle Fragen: ${pct} %` }),
      ...(exam.passing == null ? [] : [el("p", { class: "exam-score", text: passingText(exam, correctCount, graded.length) })]),
      el("p", {
        class: "item-hint",
        text: exam.passing != null
          ? "Lernindikator, keine Bestehensgarantie: Die Fragen sind selbst formuliert. Die echte Prüfung enthält zusätzlich bis zu fünf ungewertete Fragen."
          : `Orientierungswert: Offizielle Bestehensgrenze 62 % (Foundations, 40 Fragen) bzw. 68 % (Administrator, 60 Fragen). Hinweis: Dieses Ergebnis beruht auf einer kleinen${examIsFiltered ? " und gefilterten" : ""} Stichprobe (${graded.length} Fragen).`
      })
    ]);

    // 2) Beobachtung — nur belegbare Fakten, keine Ursachen-Vermutungen
    const observationItems = [
      `${answered.length} von ${graded.length} Fragen beantwortet`,
      `${wrong.length} falsche Antwort${wrong.length === 1 ? "" : "en"}`
    ];
    if (open.length) {
      observationItems.push(`${open.length} unbeantwortet, sie zählen im Ergebnis als nicht richtig`);
    }
    const wrongByDomain = new Map();
    for (const entry of wrong) {
      const id = entry.item.content.examDomainId;
      wrongByDomain.set(id, (wrongByDomain.get(id) || 0) + 1);
    }
    const domains = domainMap();
    const topDomain = [...wrongByDomain.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topDomain && topDomain[1] >= 2) {
      observationItems.push(`In diesem Versuch lagen ${topDomain[1]} Fehler im Bereich „${domains.get(topDomain[0])?.name || topDomain[0]}“`);
    }
    const observationCard = el("section", { class: "card exam-result-section" }, [
      el("h2", { text: "Beobachtung" }),
      el("ul", { class: "exam-observation-list" }, observationItems.map((text) => el("li", { text })))
    ]);

    const domainCard = el("section", { class: "card exam-result-section" }, [
      el("h2", { text: "Ergebnis je Thema" }),
      el("p", { class: "item-hint", text: exam.passing == null
        ? "Schwächstes Thema zuerst. In Klammern steht der Anteil an der echten Prüfung. Bei wenigen Fragen je Thema nur ein grober Hinweis."
        : "Schwächstes Thema zuerst. In Klammern steht der Anteil an der echten Prüfung." }),
      el("ul", { class: "exam-observation-list" }, summarizeExamDomains(graded).map(({ id, correct, total }) =>
        el("li", { text: `${domains.get(id)?.name || id} (${domains.get(id)?.weightPercent ?? "?"} %): ${correct} von ${total} richtig` })))
    ]);

    // 3) Nächste Aktion
    const resultActions = el("div", { class: "exam-actions exam-result-actions" });
    const back = el("button", {
      class: "secondary-btn", text: "Zur Übungsauswahl",
      attrs: { type: "button" }, on: { click: () => showSetup() }
    });
    if (!wrong.length && !open.length) {
      resultActions.appendChild(el("button", {
        class: "primary-btn",
        text: "Weiterlernen",
        attrs: { type: "button" },
        on: { click: () => navigate("#/learn") }
      }));
    } else {
      resultActions.appendChild(el("button", {
        class: "primary-btn",
        text: wrong.length ? "Fehler gezielt üben" : "Offene Fragen üben",
        attrs: { type: "button" },
        on: { click: () => startFreePractice(runHost, reviewPracticeItems(wrong.length ? wrong : open), showSetup, wrong.length ? "Gezielte Wiederholung" : "Offene Fragen") }
      }));
      if (wrong.length && open.length) {
        resultActions.appendChild(el("button", {
          class: "secondary-btn",
          text: "Offene Fragen üben",
          attrs: { type: "button" },
          on: { click: () => startFreePractice(runHost, reviewPracticeItems(open), showSetup, "Offene Fragen") }
        }));
      }
    }
    resultActions.appendChild(back);

    host.replaceChildren(...[resultTitle, scoreCard, resultActions, domainCard, observationCard].filter(Boolean));
    if (expired) host.appendChild(el("p", { class: "item-hint", text: "Die Zeit ist abgelaufen. Deine bisherigen Antworten wurden ausgewertet." }));
    if (saveError) {
      host.appendChild(el("p", { attrs: { role: "alert" }, text: stored
        ? "Dein Ergebnis ist sichtbar. Öffne die Prüfungsansicht erneut, um das Speichern zu wiederholen."
        : "Dein Ergebnis ist sichtbar. Der Lernstand konnte nicht gespeichert werden." }));
    }

    // 4) Detailübersicht
    host.appendChild(el("h2", { text: "Antworten ansehen" }));
    for (const [label, results] of [["Falsch", wrong], ["Offen", open], ["Richtig", graded.filter(({ correct }) => correct)]]) {
      if (!results.length) continue;
      const group = el("details", { class: "exam-review-group" }, [el("summary", { text: `${label} (${results.length})` })]);
      group.open = label === "Falsch";
      results.forEach((result) => {
        const topic = domains.get(result.item.content.examDomainId)?.name;
        group.appendChild(renderExamReview(result, optionOrderByKey.get(result.key), topic));
      });
      host.appendChild(group);
    }
    focusContent(resultTitle, { page: true });
  }

  prev.addEventListener("click", () => goTo(current - 1));
  next.addEventListener("click", () => goTo(current + 1));
  submitBtn.addEventListener("click", async () => {
    const open = examQuestions.length - answers.size;
    if (open && !(await ask(`Noch ${open} von ${examQuestions.length} Fragen sind offen. Möchtest du jetzt abgeben?`, {
      cancelText: "Weiterprüfen", confirmText: "Jetzt abgeben", preferCancel: true
    }))) return;
    submit(Date.now() >= deadline);
  });
  pauseBtn.addEventListener("click", async () => {
    if (isOutdated()) {
      handleSuperseded();
      return;
    }
    if (Date.now() >= deadline) {
      submit(true);
      return;
    }
    const confirmed = await ask(
      "Deine Antworten bleiben gespeichert. Die Prüfungszeit läuft im Hintergrund weiter. Möchtest du die Prüfung jetzt unterbrechen?",
      { cancelText: "Weiterprüfen", confirmText: "Unterbrechen (Zeit läuft weiter)" }
    );
    if (!confirmed) return;
    if (!saveBeforeLeaving()) return;
    stop();
    pauseToSetup();
  });
  cancelBtn.addEventListener("click", async () => {
    if (!(await confirmAbandon())) return;
    stop();
    showSetup(`${exam.label} abgebrochen.`);
  });

  if (savedExam?.submitted || deadline <= Date.now()) {
    submit(savedExam?.submitted !== "manual");
    return;
  }
  goTo(current, false);
  timerHandle = setInterval(updateTimer, 250);
  updateTimer();
  focusContent(title, { page: true });
}

function passingText({ passing }, correct, total) {
  const verdict = examPassed(correct, total, passing) ? "Bestehensgrenze erreicht" : "Bestehensgrenze nicht erreicht";
  return `${verdict}: ${Math.ceil(passing * total / 100)} von ${total} nötig (${passing} %)`;
}

function renderExamReview({ q, index, selected, correct }, optionOrder = null, topic = "") {
  const label = !selected.size ? "Unbeantwortet" : correct ? "Richtig" : "Falsch";
  const detail = el("details", { class: "exam-review" });
  detail.appendChild(el("summary", {}, [
    document.createTextNode([`Frage ${index + 1}`, label, topic].filter(Boolean).join(" · ")),
    el("span", { class: "exam-review-question", text: q.questionText || q.text, attrs: { lang: "en" } })
  ]));
  if (q.scenario) detail.appendChild(el("p", { class: "item-scenario", text: q.scenario, attrs: { lang: "en" } }));
  detail.appendChild(el("p", { class: "item-question", text: q.questionText || q.text, attrs: { lang: "en" } }));
  const deText = q.questionTextDe || q.textDe;
  if (deText) detail.appendChild(el("p", { class: "item-question-de", text: deText, attrs: { lang: "de" } }));
  if (q.germanExplanation) detail.appendChild(el("p", { text: q.germanExplanation }));
  const optionById = new Map(q.options.map((option) => [option.id, option]));
  const orderedOptions = (optionOrder || q.options.map((option) => option.id))
    .map((id) => optionById.get(id)).filter(Boolean);
  orderedOptions.forEach((option) => {
    const verdict = option.correct ? "Richtige Option" : "Falsche Option";
    detail.appendChild(el("p", { class: "option-explanation" }, [
      el("strong", { text: option.text, attrs: { lang: "en" } }),
      document.createTextNode(` · ${verdict}${selected.has(option.id) ? " · von dir gewählt" : ""}`),
      el("br"),
      document.createTextNode(option.explanation || "")
    ]));
  });
  return detail;
}
