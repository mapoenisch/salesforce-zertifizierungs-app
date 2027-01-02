// views/quiz/setup.js — Auswahlseite: Übungsarten, Filter und unterbrochene Prüfungen.

import { state, refreshLearningData, domainMap, pathCertifications } from "../../state.js";
import { examDraftKey, readDraft, withDraftLock, writeDraft } from "../../sessionDrafts.js";
import { readExamResults } from "../../examResults.js";
import { knownContentIds } from "../../learning.js";
import { openExamEnglishModal } from "../examEnglish.js";
import { el, clear, shuffle, certLabel, focusContent, confirmDialog, icon } from "../../utils.js";
import { MINI_EXAM_COUNT, MINI_EXAM_SECONDS, examConfig, fullExamPool, isExamEligible, selectExamEntries } from "../../examSession.js";
import { PATTERNS, patternsIn } from "../../questionPatterns.js";
import { allQuizItems, filterPool } from "../../quizPools.js";
import { startExam } from "./examRun.js";
import { startFreePractice } from "./practiceRun.js";

const FILTER_KEY_LABELS = {
  certification: "Zertifizierung",
  examDomainId: "Prüfungsthema",
  cefr: "Englisch-Niveau",
  format: "Übungsformat",
  pattern: "Frageart",
  difficulty: "Schwierigkeit",
  errorStatus: "Lernstatus"
};

/** `#/quiz?mode=…` hebt eine Karte hervor, ohne etwas zu starten. */
const MODE_CARDS = { practice: "mode-practice-title", mini: "mode-exam-title", full: "mode-full-title" };

const FILTER_VALUE_LABELS = {
  certification: { both: "Beide Pfade", foundations: "Foundations", administrator: "Administrator" },
  cefr: { both: "Beide", B1: "B1 Grundlagen", B2: "B2 komplexer" },
  format: {
    all: "Alle", vocabulary: "Vokabel im Kontext", definition: "Definitions-Matching",
    question: "Szenario-Frage", "readingPassage": "Reading-Passage (alle)",
    "readingPassage-single": "Reading-Passage (einteilig)", "readingPassage-multi": "Reading-Passage (mehrteilig)"
  },
  pattern: { all: "Alle", ...Object.fromEntries(PATTERNS.map(({ id, label }) => [id, label])) },
  difficulty: { all: "Alle", easy: "Leicht", medium: "Mittel", hard: "Schwer" },
  errorStatus: { all: "Alle", wrong: "Zuletzt falsch beantwortet", later: "Mit „Vormerken“ markiert", new: "Noch nicht geübt" }
};

function filterValueLabel(key, value) {
  if (key === "examDomainId") return domainMap().get(value)?.name || value;
  return FILTER_VALUE_LABELS[key]?.[value] || value;
}

/** Fragearten, zu denen es im Lernpfad Aufgaben gibt. */
const offeredPatterns = (certifications) =>
  patternsIn(allQuizItems().filter(({ content }) => certifications.includes(content.certification)));

function loadExamDraft(draftKey, path) {
  const saved = readDraft(draftKey);
  if (saved?.path !== path || examDraftKey(saved.type, path) !== draftKey || !Number.isFinite(saved.deadline) ||
      !Array.isArray(saved.examKeys) || !saved.examKeys.length) return null;
  return saved;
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
  const validDomain = certifications.includes(domainMap().get(requestedDomain)?.certification) ? requestedDomain : "all";
  const defaultFilters = {
    certification: activePath === "administrator-full" ? "both" : activePath,
    examDomainId: "all", cefr: "both", format: "all", pattern: "all", difficulty: "all", errorStatus: "all"
  };
  const requestedPattern = queryParams.get("pattern");
  const validPattern = offeredPatterns(certifications).some(({ id }) => id === requestedPattern) ? requestedPattern : "all";
  const filters = { ...defaultFilters, examDomainId: validDomain, pattern: validPattern };

  const status = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });
  setup.appendChild(status);

  const freeMeta = el("p", { class: "mode-card-meta", attrs: { id: "mode-practice-meta", role: "status" } });
  const freeBtn = el("button", {
    class: "primary-btn",
    text: "Gezielt üben starten",
    attrs: { type: "button", "aria-describedby": "mode-practice-meta" }
  });
  const examBtn = el("button", {
    class: "secondary-btn",
    text: "Tempotraining starten",
    attrs: { type: "button" }
  });
  const fullExamBtns = certifications.map((certification) => {
    return el("button", {
      class: "secondary-btn",
      text: `${certLabel(certification)} starten`,
      attrs: { type: "button" },
      on: { click: () => startFullExam(certification) }
    });
  });

  // Die Filter liegen in der Karte „Gezielt üben“, weil sie nur dort wirken.
  const filterCount = el("p", { class: "active-filter-count" });
  const activeChips = el("div", { class: "active-filter-chips" });
  const formHost = el("details", { class: "quiz-filters" });
  if (validDomain !== "all" || validPattern !== "all") formHost.open = true;
  formHost.appendChild(el("summary", { text: "Filter anpassen" }));
  const fields = el("div");
  formHost.appendChild(fields);
  const filterBox = el("section", { class: "quiz-filter-box", attrs: { "aria-labelledby": "quiz-filter-title" } }, [
    el("div", { class: "card-head-row" }, [
      el("h3", { text: "Filter", attrs: { id: "quiz-filter-title" } }),
      filterCount
    ]),
    activeChips,
    formHost
  ]);

  const modeList = el("div", { class: "mode-list" }, [
    modeCard({
      id: "practice",
      title: "Gezielt üben",
      text: "Ohne Zeitdruck, mit Erklärung direkt nach jeder Antwort.",
      metas: [freeMeta],
      buttons: [freeBtn],
      extra: filterBox
    }),
    modeCard({
      id: "exam",
      title: "Tempotraining",
      text: "Zügig lesen und entscheiden, auf Englisch. Die echte Prüfung lässt dir mehr Zeit: gut anderthalb Minuten je Frage.",
      metas: [el("p", { class: "mode-card-meta", text: `${MINI_EXAM_COUNT} Fragen in ${MINI_EXAM_SECONDS / 60} Minuten` })],
      buttons: [examBtn]
    }),
    modeCard({
      id: "full",
      title: "Vollprüfung",
      text: "So umfangreich wie die echte Prüfung, auf Englisch und mit allen Themen.",
      metas: certifications.map((certification) => {
        const { count, unscored, seconds } = examConfig(certification, state.content.exams);
        const prefix = certifications.length > 1 ? `${certLabel(certification)}: ` : "";
        return el("p", { class: "mode-card-meta", text: `${prefix}${count + unscored} Fragen in ${seconds / 60} Minuten, davon ${unscored} ohne Wertung` });
      }),
      buttons: fullExamBtns
    })
  ]);
  setup.appendChild(modeList);

  function refreshActiveFilters() {
    const activeKeys = Object.keys(defaultFilters).filter((key) => filters[key] !== defaultFilters[key]);
    filterCount.textContent = activeKeys.length === 0
      ? "Keine Filter aktiv"
      : `${activeKeys.length} Filter aktiv`;
    filterCount.classList.toggle("active-filter-count-on", activeKeys.length > 0);

    clear(activeChips);
    for (const key of activeKeys) {
      const removeBtn = el("button", {
        class: "filter-chip-remove",
        attrs: { type: "button", "aria-label": `Filter ${FILTER_KEY_LABELS[key]} entfernen` },
        on: {
          click: () => {
            filters[key] = defaultFilters[key];
            syncFiltersUI();
            updateSetup();
            // Der angeklickte Knopf ist weg: Fokus in der Filterbox halten.
            (activeChips.querySelector("button") ?? formHost.querySelector("summary")).focus();
          }
        }
      }, [icon("cross", { size: 14 })]);
      activeChips.appendChild(el("span", { class: "filter-chip" }, [
        el("span", { text: `${FILTER_KEY_LABELS[key]}: ${filterValueLabel(key, filters[key])}` }),
        removeBtn
      ]));
    }
    activeChips.hidden = activeKeys.length === 0;
  }

  const pauseToSetup = () => ctx.navigate("#/quiz");
  const miniKey = examDraftKey("mini", activePath);
  const fullKey = examDraftKey("full", activePath);
  const savedExams = [miniKey, fullKey].map((draftKey) => loadExamDraft(draftKey, activePath)).filter(Boolean);
  // Abgegebene oder abgelaufene Versuche werden nacheinander ausgewertet, sobald nichts anderes läuft.
  const dueExams = savedExams.filter((saved) => saved.submitted || saved.deadline <= Date.now());
  const runningExams = savedExams.filter((saved) => !dueExams.includes(saved));
  const runningKeys = new Set(runningExams.map((saved) => examDraftKey(saved.type, activePath)));

  function updateSetup(message = "") {
    status.textContent = message;
    refreshActiveFilters();
    const count = filterPool(allQuizItems(), filters).length;
    freeMeta.textContent = count > 0
      ? `${count} Aufgabe${count === 1 ? "" : "n"} verfügbar`
      : "Keine Aufgabe passt zu diesen Filtern.";
    freeBtn.disabled = count === 0;
    // Je Prüfungsart läuft nur ein Versuch; der Hinweis dazu steht in der Karte darüber.
    examBtn.disabled = runningKeys.has(miniKey);
    for (const button of fullExamBtns) button.disabled = runningKeys.has(fullKey);
  }

  const syncFiltersUI = renderFilterForm(fields, filters, defaultFilters, activePath, certifications, () => updateSetup());
  updateSetup();

  const runHost = el("div");
  container.appendChild(runHost);

  for (const saved of runningExams) setup.insertBefore(resumeBanner(saved), modeList);

  /** Aktueller Stand des Versuchs oder null, wenn der Platz inzwischen leer ist oder einem anderen gehört. */
  function latestOf(saved) {
    const latest = loadExamDraft(examDraftKey(saved.type, activePath), activePath);
    return latest?.deadline === saved.deadline && latest.sessionId === saved.sessionId ? latest : null;
  }

  /** Karte für einen unterbrochenen Versuch: fortsetzen, verwerfen oder nach Zeitablauf auswerten. */
  function resumeBanner(saved) {
    const draftKey = examDraftKey(saved.type, activePath);
    const { label } = examConfig(saved.type, state.content.exams);
    const info = el("p");
    const close = () => {
      clearInterval(timer);
      banner.remove();
      runningKeys.delete(draftKey);
    };
    const resume = () => {
      close();
      return runLocked(draftKey, () => {
        const latest = latestOf(saved);
        if (!latest) {
          showSetup("Dieser Prüfungsentwurf ist nicht mehr verfügbar.");
          return;
        }
        setup.hidden = true;
        startExam(runHost, [], showSetup, pauseToSetup, latest, ctx.navigate);
      });
    };
    const discard = async () => {
      // Läuft der Versuch in einem anderen Tab weiter, zeigt die Auswahl erst den aktuellen Stand.
      const isCurrent = () => {
        const latest = latestOf(saved);
        return Boolean(latest) && latest.revision === saved.revision;
      };
      if (!isCurrent()) {
        close();
        pauseToSetup();
        return;
      }
      const answeredCount = saved.answers?.length || 0;
      const confirmed = await confirmDialog(answeredCount > 0
        ? `Diesen unterbrochenen Versuch verwerfen? ${answeredCount} von ${saved.examKeys.length} gespeicherten Antworten gehen dabei verloren.`
        : "Diesen unterbrochenen Prüfungsversuch verwerfen?", {
        cancelText: "Weiterprüfen",
        confirmText: "Versuch verwerfen",
        danger: true,
        signal: ctx.signal
      });
      if (!confirmed || ctx.signal.aborted || !banner.isConnected) return;
      await runLocked(draftKey, () => {
        if (!isCurrent()) {
          close();
          pauseToSetup();
          return;
        }
        if (!writeDraft(draftKey, null)) {
          status.textContent = "Der Prüfungsentwurf konnte nicht gelöscht werden.";
          return;
        }
        close();
        showSetup("Prüfungsentwurf verworfen.");
      });
    };
    const banner = el("div", { class: "card studio-celebration-card" }, [
      el("h2", { text: `Unterbrochen: ${label}` }),
      info,
      el("div", { class: "quiz-actions" }, [
        el("button", { class: "primary-btn", text: `${label} fortsetzen`, attrs: { type: "button" }, on: { click: resume } }),
        el("button", { class: "secondary-btn", text: "Verwerfen", attrs: { type: "button" }, on: { click: discard } })
      ])
    ]);
    const updateTime = () => {
      const remaining = Math.max(0, Math.ceil((saved.deadline - Date.now()) / 1000));
      if (!remaining) {
        close();
        dueExams.push(saved);
        // Läuft gerade etwas anderes, folgt die Auswertung bei der Rückkehr zur Auswahl.
        if (!setup.hidden) showSetup();
        return;
      }
      info.textContent = `Die Prüfungszeit läuft weiter: aktuell noch ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} Min. Restzeit · ${saved.answers?.length || 0} von ${saved.examKeys.length} Fragen beantwortet. Bis dahin kannst du ${draftKey === miniKey ? "kein neues Tempotraining" : "keine neue Vollprüfung"} starten.`;
    };
    const timer = setInterval(updateTime, 1000);
    ctx.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
    updateTime();
    return banner;
  }

  /** Der erste Schreibvorgang der Prüfung liegt noch innerhalb der Sperre. */
  function runLocked(draftKey, run) {
    return withDraftLock(draftKey, () => {
      if (!ctx.signal.aborted && !setup.hidden) run();
    });
  }

  function evaluateDueExam() {
    const due = dueExams.shift();
    if (!due) return false;
    setup.hidden = true;
    withDraftLock(examDraftKey(due.type, activePath), () => {
      if (ctx.signal.aborted) return;
      // Ein anderer Tab kann den Versuch schon ausgewertet und einen neuen gestartet haben.
      if (latestOf(due)) startExam(runHost, [], showSetup, pauseToSetup, due, ctx.navigate);
      else pauseToSetup();
    });
    return true;
  }

  function showSetup(message = "") {
    runHost.replaceChildren();
    if (evaluateDueExam()) return;
    setup.hidden = false;
    updateSetup(message);
    focusContent(setupTitle, { page: true });
  }

  freeBtn.addEventListener("click", () => {
    setup.hidden = true;
    startFreePractice(runHost, shuffle(filterPool(allQuizItems(), filters)), showSetup);
  });

  /** Ein anderer Tab kann seit dem Öffnen dieser Seite eine Prüfung gestartet haben. Sie wird nie ersetzt. */
  function startNew(type, selectEntries) {
    const draftKey = examDraftKey(type, activePath);
    return runLocked(draftKey, () => {
      if (loadExamDraft(draftKey, activePath)) {
        pauseToSetup();
        return;
      }
      setup.hidden = true;
      startExam(runHost, selectEntries(), showSetup, pauseToSetup, null, ctx.navigate, { type });
    });
  }

  examBtn.addEventListener("click", () => startNew("mini", () => {
    const pool = filterPool(allQuizItems().filter(isExamEligible), defaultFilters);
    return selectExamEntries(pool, domainMap(), MINI_EXAM_COUNT);
  }));

  function startFullExam(certification) {
    return startNew(certification, () => {
      const { count, unscored } = examConfig(certification, state.content.exams);
      return selectExamEntries(fullExamPool(allQuizItems(), certification), domainMap(), count, unscored,
        knownContentIds(state.activity, state.progressByContentId, readExamResults()));
    });
  }

  if (evaluateDueExam()) return;
  const modeTitle = MODE_CARDS[queryParams.get("mode")];
  if (modeTitle) focusContent(setup.querySelector(`[aria-labelledby="${modeTitle}"]`));
}

/** Eine Zeile der Auswahl: links Beschreibung, rechts Start, darunter optional Zusatzinhalt. */
function modeCard({ id, title, text, metas, buttons, extra }) {
  return el("section", { class: "card mode-card", attrs: { "aria-labelledby": `mode-${id}-title` } }, [
    el("div", { class: "mode-card-main" }, [
      el("div", { class: "mode-card-info" }, [
        el("h2", { text: title, attrs: { id: `mode-${id}-title` } }),
        el("p", { class: "mode-card-text", text }),
        ...metas
      ]),
      el("div", { class: "mode-card-actions" }, buttons)
    ]),
    ...(extra ? [extra] : [])
  ]);
}

// ---------- Filterformular ----------

function renderFilterForm(host, filters, defaultFilters, activePath, certifications, onChange) {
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

  const patternField = selectField(FILTER_KEY_LABELS.pattern, filters, "pattern", [
    ["all", FILTER_VALUE_LABELS.pattern.all], ...offeredPatterns(certifications).map(({ id, label }) => [id, label])
  ]);
  selects.push({ key: "pattern", el: patternField.querySelector("select") });
  row1.appendChild(patternField);

  const errField = selectField(FILTER_KEY_LABELS.errorStatus, filters, "errorStatus", Object.entries(FILTER_VALUE_LABELS.errorStatus));
  selects.push({ key: "errorStatus", el: errField.querySelector("select") });
  row1.appendChild(errField);
  host.appendChild(row1);

  const secondaryDetails = el("details", { class: "quiz-filters-secondary" });
  secondaryDetails.appendChild(el("summary", { text: "Weitere Filter" }));
  const row2 = el("div", { class: "filter-row" });
  if (activePath === "administrator-full") {
    const f = selectField("Zertifizierung", filters, "certification", [
      ["both", "Beide Pfade"], ["foundations", "Nur Foundations"], ["administrator", "Nur Administrator"]
    ]);
    selects.push({ key: "certification", el: f.querySelector("select") });
    row2.appendChild(f);
  }
  const cefrField = selectField(FILTER_KEY_LABELS.cefr, filters, "cefr", Object.entries(FILTER_VALUE_LABELS.cefr));
  selects.push({ key: "cefr", el: cefrField.querySelector("select") });
  row2.appendChild(cefrField);

  const diffField = selectField("Schwierigkeit", filters, "difficulty", [
    ["all", "Alle"], ["easy", "Leicht"], ["medium", "Mittel"], ["hard", "Schwer"]
  ]);
  selects.push({ key: "difficulty", el: diffField.querySelector("select") });
  row2.appendChild(diffField);
  secondaryDetails.appendChild(row2);
  host.appendChild(secondaryDetails);

  host.addEventListener("change", () => onChange());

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
        onChange();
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
