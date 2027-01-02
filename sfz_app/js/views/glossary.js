// views/glossary.js — Durchsuchbares Glossar aller Vokabeln mit Filtern und persönlichem Wiederholungsstatus.

import { state, domainMap, pathCertifications, refreshLearningData } from "../state.js";
import { markForReview, markManyForReview, unmarkForReview } from "../learning.js";
import { openExamEnglishModal } from "./examEnglish.js";
import { el, clear, certLabel, formatDateDE, setMarkLabel } from "../utils.js";
import { termsUsedIn } from "../glossaryTerms.js";
import { isOfferedContent } from "../learningScope.js";
import { renderConfusables } from "../itemRenderer.js";

const PAGE_SIZE = 40;

export async function render(container, ctx) {
  clear(container);
  await refreshLearningData();
  if (ctx?.signal?.aborted) return;
  const refBtn = el("button", {
    class: "secondary-btn compact-link-btn",
    text: "Leitfaden: Prüfungsenglisch",
    attrs: { type: "button" },
    on: { click: () => openExamEnglishModal(refBtn, "Zurück zum Glossar") }
  });
  const headRow = el("div", { class: "view-header-row" }, [
    el("h1", { text: "Glossar" }),
    refBtn
  ]);
  container.appendChild(headRow);

  const activePath = state.settings.certificationPath;
  const certifications = pathCertifications(activePath);
  // Bei Foundations-only/Administrator-only wird der Zertifizierungsfilter gar nicht erst angezeigt
  // (fest auf den Pfad gesetzt). Nur administrator-full bietet Beide/Foundations/Administrator zur Wahl.
  const filters = { search: "", certification: activePath === "administrator-full" ? "both" : activePath, examDomainId: "all", cefr: "both", status: "all" };
  const domainsById = domainMap();
  const domains = [...domainsById.values()].filter((d) => certifications.includes(d.certification));
  const indexedVocab = state.content.vocabulary.filter(isOfferedContent).map((v) => ({
    v,
    termLower: v.term.toLowerCase(),
    explanationLower: v.germanExplanation.toLowerCase()
  }));

  const formCard = el("div", { class: "card glossary-filter-card" });
  const searchInput = el("input", { attrs: { type: "search", name: "search", autocomplete: "off", placeholder: "z. B. Datensatz…" } });
  let searchTimer = null;
  ctx?.signal?.addEventListener("abort", () => clearTimeout(searchTimer), { once: true });
  searchInput.addEventListener("input", () => {
    filters.search = searchInput.value.toLowerCase();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderList, 150);
  });
  formCard.appendChild(el("label", { class: "filter-field" }, [el("span", { text: "Suche" }), searchInput]));

  const filterDetails = el("details", { class: "quiz-filters glossary-filters-details" });
  const filterSummary = el("summary", { text: "Weitere Filter (Thema, Englisch-Niveau, Lernstatus)" });
  filterDetails.appendChild(filterSummary);

  filterDetails.appendChild(el("p", {
    class: "filter-hint",
    text: "Prüfungsthema = offizieller Themenbereich der Prüfung · Englisch-Niveau: B1 Grundlagen, B2 komplexer."
  }));
  const row = el("div", { class: "filter-row" });
  const selectControls = [];
  if (activePath === "administrator-full") {
    const field = selectField("Zertifizierung", filters, "certification", [
      ["both", "Beide Pfade"], ["foundations", "Nur Foundations"], ["administrator", "Nur Administrator"]
    ], onFilterChange);
    selectControls.push({ key: "certification", defaultVal: "both", select: field.querySelector("select") });
    row.appendChild(field);
  }
  const domainField = selectField("Prüfungsthema", filters, "examDomainId", [
    ["all", "Alle"], ...domains.map((d) => [d.id, `${d.name} (${certLabel(d.certification)})`])
  ], onFilterChange);
  selectControls.push({ key: "examDomainId", defaultVal: "all", select: domainField.querySelector("select") });
  row.appendChild(domainField);

  const cefrField = selectField("Englisch-Niveau", filters, "cefr", [
    ["both", "Beide"], ["B1", "B1"], ["B2", "B2"]
  ], onFilterChange);
  selectControls.push({ key: "cefr", defaultVal: "both", select: cefrField.querySelector("select") });
  row.appendChild(cefrField);

  const statusField = selectField("Lernstatus", filters, "status", [
    ["all", "Alle"],
    ["unseen", "Noch nicht gelernt"],
    ["relearn", "Erneut lernen"],
    ["later", "Vorgemerkt"],
    ["active", "In Wiederholung"]
  ], onFilterChange);
  selectControls.push({ key: "status", defaultVal: "all", select: statusField.querySelector("select") });
  row.appendChild(statusField);

  filterDetails.appendChild(row);
  const resetBtn = el("button", { class: "secondary-btn", text: "Filter zurücksetzen", attrs: { type: "button" } });
  function updateFilterSummary() {
    const activeCount = selectControls.filter((c) => filters[c.key] !== c.defaultVal).length;
    filterSummary.textContent = activeCount > 0
      ? `Weitere Filter (${activeCount} aktiv)`
      : "Weitere Filter (Thema, Englisch-Niveau, Lernstatus)";
  }
  function onFilterChange() {
    updateFilterSummary();
    renderList();
  }
  function resetFilters() {
    filters.search = "";
    searchInput.value = "";
    for (const ctrl of selectControls) {
      filters[ctrl.key] = ctrl.defaultVal;
      ctrl.select.value = ctrl.defaultVal;
    }
    updateFilterSummary();
    renderList();
  }
  resetBtn.addEventListener("click", resetFilters);
  filterDetails.appendChild(el("div", { class: "filter-actions-row" }, [resetBtn]));
  formCard.appendChild(filterDetails);
  container.appendChild(formCard);

  const countStatus = el("p", { class: "glossary-count", attrs: { role: "status" } });
  const bulkMarkBtn = el("button", {
    class: "secondary-btn compact-link-btn",
    text: "Angezeigte vormerken",
    attrs: { type: "button", hidden: "" }
  });
  const countRow = el("div", { class: "glossary-count-row" }, [countStatus, bulkMarkBtn]);
  container.appendChild(countRow);

  const listHost = el("div", { class: "glossary-list" });
  container.appendChild(listHost);

  let currentMatches = [];
  let visibleCount = PAGE_SIZE;
  bulkMarkBtn.addEventListener("click", async () => {
    if (bulkMarkBtn.getAttribute("aria-disabled") === "true") return;
    const toMark = currentMatches.slice(0, visibleCount).filter((v) => state.progressByContentId.get(v.id)?.flag !== "later");
    if (toMark.length === 0) return;
    bulkMarkBtn.setAttribute("aria-disabled", "true");
    try {
      await markManyForReview(toMark.map((v) => ({ content: v, contentType: "vocabulary" })));
      const hadFocus = document.activeElement === bulkMarkBtn;
      renderList();
      if (hadFocus && bulkMarkBtn.hidden) searchInput.focus();
      countStatus.textContent = `${toMark.length} ${toMark.length === 1 ? "Begriff" : "Begriffe"} zum Wiederholen vorgemerkt.`;
    } catch {
      countStatus.textContent = "Die Auswahl konnte nicht gespeichert werden.";
    } finally {
      bulkMarkBtn.removeAttribute("aria-disabled");
    }
  });

  // Treffer aus Lernpfaden, die der aktive Pfad nicht enthält: nur bei einer Suche und
  // ohne Themenfilter, weil die Prüfungsthemen an den Pfad gebunden sind.
  // Wer nur Foundations lernt, sieht von den übrigen Begriffen nur die aus seinen Übungsfragen.
  const onlyUsedTerms = activePath === "foundations";
  let usedTerms = null;
  function isInOwnQuestions(v) {
    usedTerms ??= termsUsedIn(state.content.vocabulary, [...state.content.questions, ...state.content.readingPassages]
      .filter(({ certification }) => certifications.includes(certification)).map((content) => ({ content })));
    return usedTerms.has(v.id);
  }
  function otherPathMatches() {
    if (!filters.search || filters.examDomainId !== "all") return [];
    return indexedVocab
      .filter(({ v, termLower, explanationLower }) =>
        !certifications.includes(v.certification) &&
        (termLower.includes(filters.search) || explanationLower.includes(filters.search)) &&
        (filters.cefr === "both" || v.cefr === filters.cefr) &&
        matchesStatus(v) &&
        (!onlyUsedTerms || isInOwnQuestions(v)))
      .map(({ v }) => v);
  }
  function matchesStatus(v) {
    if (filters.status === "all") return true;
    const p = state.progressByContentId.get(v.id);
    if (filters.status === "unseen") return !p;
    if (filters.status === "relearn") return p?.flag === "relearn";
    if (filters.status === "later") return p?.flag === "later";
    return Boolean(p) && p.flag !== "relearn" && p.flag !== "later";
  }
  function otherPathSection(others) {
    const section = el("section", { class: "glossary-other-paths" }, [
      el("h2", { text: `${onlyUsedTerms ? "Kommt in deinen Übungsfragen vor" : "In anderen Lernpfaden"} (${others.length})` }),
      el("p", {
        class: "item-hint",
        text: onlyUsedTerms
          ? "Diese Begriffe gehören zum Administrator-Lernpfad, stehen aber auch in Foundations-Aufgaben."
          : "Diese Begriffe gehören nicht zu deinem aktiven Lernpfad."
      })
    ]);
    // Ohne „Vormerken“: Die Tageseinheit bringt nur Begriffe aus dem aktiven Lernpfad.
    others.slice(0, PAGE_SIZE).forEach((v) => section.appendChild(renderCard(v, domainsById.get(v.examDomainId), { canMark: false })));
    return section;
  }

  function renderList() {
    clear(listHost);
    const others = otherPathMatches();
    const matches = indexedVocab
      .filter(({ v, termLower, explanationLower }) => {
        if (!certifications.includes(v.certification)) return false;
        if (filters.certification !== "both" && v.certification !== filters.certification) return false;
        if (filters.examDomainId !== "all" && v.examDomainId !== filters.examDomainId) return false;
        if (filters.cefr !== "both" && v.cefr !== filters.cefr) return false;
        if (!matchesStatus(v)) return false;
        if (filters.search && !termLower.includes(filters.search) && !explanationLower.includes(filters.search)) return false;
        return true;
      })
      .map(({ v }) => v);

    currentMatches = matches;
    visibleCount = 0;

    if (matches.length === 0) {
      bulkMarkBtn.hidden = true;
      const elsewhere = onlyUsedTerms
        ? `0 Treffer im Glossar, ${others.length} aus deinen Übungsfragen`
        : `0 Treffer in deinem Lernpfad, ${others.length} in anderen`;
      countStatus.textContent = others.length ? elsewhere : "0 Treffer";
      if (others.length) {
        listHost.appendChild(otherPathSection(others));
        return;
      }
      const emptyReset = el("button", { class: "secondary-btn", text: "Filter zurücksetzen", attrs: { type: "button" } });
      emptyReset.addEventListener("click", () => { resetFilters(); searchInput.focus(); });
      listHost.appendChild(el("div", { class: "card" }, [
        el("p", { text: "Keine Begriffe für diese Filter gefunden." }),
        emptyReset
      ]));
      return;
    }

    let rendered = 0;
    function appendBatch() {
      const nextSlice = matches.slice(rendered, rendered + PAGE_SIZE);
      const frag = document.createDocumentFragment();
      nextSlice.forEach((v) => frag.appendChild(renderCard(v, domainsById.get(v.examDomainId))));
      listHost.appendChild(frag);
      rendered += nextSlice.length;
      visibleCount = rendered;
      const unmarkedVisible = matches.slice(0, rendered).some((v) => state.progressByContentId.get(v.id)?.flag !== "later");
      bulkMarkBtn.hidden = !unmarkedVisible;
      countStatus.textContent = rendered < matches.length
        ? `${rendered} von ${matches.length} Begriffen angezeigt`
        : `${matches.length} ${matches.length === 1 ? "Begriff" : "Begriffe"}`;
      const bottomActions = el("div", { class: "glossary-bottom-actions" });
      if (rendered < matches.length) {
        const moreBtn = el("button", {
          class: "secondary-btn",
          text: `Weitere Begriffe anzeigen (${matches.length - rendered} verbleibend)`,
          attrs: { type: "button" }
        });
        moreBtn.addEventListener("click", () => {
          bottomActions.remove();
          appendBatch();
        });
        bottomActions.appendChild(moreBtn);
      }
      if (rendered > PAGE_SIZE || matches.length > 10) {
        const topBtn = el("button", {
          class: "secondary-btn",
          text: "Nach oben",
          attrs: { type: "button" },
          on: { click: () => { window.scrollTo({ top: 0, behavior: "smooth" }); searchInput.focus({ preventScroll: true }); } }
        });
        bottomActions.appendChild(topBtn);
      }
      if (bottomActions.childElementCount) listHost.appendChild(bottomActions);
    }

    appendBatch();
    if (others.length) listHost.appendChild(otherPathSection(others));
  }

  renderList();
}

function formatStatusInfo(progress) {
  const statusText = !progress
    ? "Noch nicht gelernt"
    : progress.flag === "intro"
    ? `Kennengelernt, erste Abfrage ab ${formatDateDE(progress.nextReviewDate)}`
    : progress.flag === "relearn"
    ? "Muss erneut gelernt werden"
    : progress.flag === "later"
    ? `Vorgemerkt${progress.nextReviewDate ? ` ab ${formatDateDE(progress.nextReviewDate)}` : ""}`
    : `Wiederholungen: ${progress.repetitions}, nächste Wiederholung: ${formatDateDE(progress.nextReviewDate)}`;
  const statusPillClass = !progress
    ? "meta-pill"
    : progress.flag === "relearn"
    ? "meta-pill meta-pill-warn"
    : "meta-pill meta-pill-status";
  return { statusText, statusPillClass };
}

function renderCard(v, domain, { canMark = true } = {}) {
  const progress = state.progressByContentId.get(v.id);
  const { statusText, statusPillClass } = formatStatusInfo(progress);

  const exampleSentence = v.clozeSentence.replace("____", v.term);

  const card = el("div", { class: "glossary-card" });
  card.appendChild(el("h2", { text: v.term, attrs: { lang: "en" } }));
  const cefrClass = v.cefr === "B2" ? "meta-pill meta-pill-b2" : "meta-pill meta-pill-b1";
  const metaPills = el("div", { class: "meta-pills" }, [
    el("span", { class: "meta-pill", text: certLabel(v.certification) }),
    el("span", { class: "meta-pill", text: domain?.name || v.examDomainId }),
    el("span", { class: cefrClass, text: `Englisch ${v.cefr}` })
  ]);
  card.appendChild(metaPills);
  card.appendChild(el("p", {}, [el("strong", { text: "Deutsch: " }), document.createTextNode(v.germanExplanation)]));
  const details = el("details", { class: "glossary-card-details" }, [
    el("summary", { text: "Kontext, Beispiel & Verwechslungsgefahr" }),
    el("p", {}, [el("strong", { text: "Kontext: " }), document.createTextNode(v.salesforceContext)]),
    el("p", { class: "example-sentence" }, [el("strong", { text: "Beispiel: " }), el("span", { text: exampleSentence, attrs: { lang: "en" } })]),
    v.confusableTerms?.length
      ? renderConfusables(v)
      : null
  ]);
  card.appendChild(details);

  const statusPill = el("span", { class: statusPillClass, text: statusText });
  const isMarked = progress?.flag === "later";
  const reviewBtn = el("button", {
    class: "secondary-btn glossary-review-btn",
    attrs: { type: "button", "aria-pressed": String(isMarked) }
  });
  setMarkLabel(reviewBtn, isMarked);
  const errorMsg = el("p", { class: "glossary-error", attrs: { role: "alert", hidden: "" } });
  reviewBtn.addEventListener("click", async () => {
    if (reviewBtn.getAttribute("aria-disabled") === "true") return;
    reviewBtn.setAttribute("aria-disabled", "true");
    errorMsg.hidden = true;
    errorMsg.textContent = "";
    const item = { content: v, contentType: "vocabulary" };
    try {
      const currentlyMarked = reviewBtn.getAttribute("aria-pressed") === "true";
      if (currentlyMarked) await unmarkForReview(item);
      else await markForReview(item);
      const nextProgress = state.progressByContentId.get(v.id);
      const nextInfo = formatStatusInfo(nextProgress);
      statusPill.className = nextInfo.statusPillClass;
      statusPill.textContent = nextInfo.statusText;
      const markedNow = nextProgress?.flag === "later";
      reviewBtn.setAttribute("aria-pressed", String(markedNow));
      setMarkLabel(reviewBtn, markedNow);
    } catch {
      errorMsg.textContent = "Status konnte nicht gespeichert werden.";
      errorMsg.hidden = false;
    } finally {
      reviewBtn.removeAttribute("aria-disabled");
    }
  });

  card.appendChild(el("div", { class: "glossary-status-row" }, [
    el("p", { class: "review-status" }, [el("strong", { text: "Status: " }), statusPill]),
    canMark ? reviewBtn : null
  ]));
  card.appendChild(errorMsg);
  return card;
}

function selectField(label, filters, key, options, onChange) {
  const wrap = el("label", { class: "filter-field" });
  wrap.appendChild(el("span", { text: label }));
  const select = el("select", { attrs: { name: key } });
  options.forEach(([value, text]) => select.appendChild(el("option", { text, attrs: { value } })));
  select.value = filters[key];
  select.addEventListener("change", () => { filters[key] = select.value; onChange(); });
  wrap.appendChild(select);
  return wrap;
}
