// itemRenderer.js — Rendert ein einzelnes Lern-/Übungselement (Vokabel, Matching, Frage, Reading-Passage)
// und ruft nach Abschluss onAnswered({correct, confidence, responseTimeMs}) auf.
// Wird sowohl vom Lernmodus (learn.js) als auch vom freien Üben (quiz.js) genutzt.

import { state, domainMap } from "./state.js";
import { computeNextProgress, emptyProgress } from "./sm2.js";
import { el, clear, shuffle, disclaimerNote, focusContent, icon, withIcon, visuallyHidden } from "./utils.js";
import { explainConfusables } from "./confusables.js";
import { readingHelp } from "./readingHelp.js";

/** Liste der leicht verwechselbaren Begriffe mit je einem Satz zur Unterscheidung. */
export function renderConfusables(content) {
  return el("div", { class: "confusable" }, [
    el("p", {}, [el("strong", { text: "Verwechslungsgefahr:" })]),
    el("ul", {}, explainConfusables(content, state.content?.vocabulary || []).map(({ term, note }) => el("li", {}, [
      el("strong", { text: term, attrs: { lang: "en" } }),
      document.createTextNode(note ? `: ${note}` : "")
    ])))
  ]);
}

function renderItemMetaPills(content, opts = {}) {
  if (!content) return null;
  const domain = domainMap().get(content.examDomainId);
  const cefrClass = content.cefr === "B2" ? "meta-pill meta-pill-b2" : "meta-pill meta-pill-b1";
  return el("div", { class: "meta-pills item-meta-pills" }, [
    opts.isIntro && el("span", { class: "meta-pill meta-pill-intro", text: "Neue Vokabel" }),
    domain && el("span", { class: "meta-pill", text: domain.name }),
    content.cefr && el("span", { class: cefrClass, text: `Englisch ${content.cefr}` })
  ]);
}

/**
 * @param {HTMLElement} container
 * @param {{content:object, contentType:string}} item
 * @param {{onAnswered: (result:{correct:boolean, confidence:number, responseTimeMs:number}) => void}} handlers
 */
export function renderItem(container, item, { onAnswered, draft: saved = {}, onDraftChange = () => {} }) {
  clear(container);
  container.__itemTimerAbort?.abort();
  const timerAbort = new AbortController();
  container.__itemTimerAbort = timerAbort;

  const { content, contentType } = item;
  const draft = itemDraft(saved, onDraftChange);
  const baseElapsed = Number(draft.data.elapsedMs) || 0;
  let accumulated = baseElapsed;
  let activeSince = performance.now();
  let hidden = document.hidden;
  // Aktive Bearbeitungszeit: Pausen und Hintergrundzeit werden nicht mitgezählt,
  // bereits gespeicherte Zeit aus einem fortgesetzten Entwurf bleibt erhalten.
  const elapsed = () => accumulated + (hidden ? 0 : performance.now() - activeSince);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (!hidden) {
        accumulated += performance.now() - activeSince;
        hidden = true;
      }
    } else if (hidden) {
      hidden = false;
      activeSince = performance.now();
    }
  }, { signal: timerAbort.signal });

  const fastTrack = item.introMode && draft.data.fastTracked;
  const finish = fastTrack ? (result) => onAnswered({ ...result, fastTracked: true }) : onAnswered;

  if (contentType === "vocabulary" && item.introMode && !fastTrack) {
    renderVocabularyIntro(container, content, elapsed, onAnswered, draft);
  } else if (contentType === "vocabulary") renderVocabulary(container, content, elapsed, finish, draft);
  else if (contentType === "definition") renderDefinition(container, content, elapsed, onAnswered, draft);
  else if (contentType === "question") renderQuestion(container, content, {}, elapsed, onAnswered, draft);
  else if (contentType === "readingPassage") renderReadingPassage(container, content, item, elapsed, onAnswered, draft);
  else container.appendChild(el("p", { text: "Unbekannter Inhaltstyp." }));
  if (!container.contains(document.activeElement)) focusContent(container.querySelector("h2"));
  return { elapsed };
}

function itemDraft(saved, onChange) {
  const data = { ...saved };
  return {
    data,
    update(patch) {
      Object.assign(data, patch);
      onChange(data);
    }
  };
}

function restoreOptionOrder(options, saved) {
  if (Array.isArray(saved) && saved.length === options.length &&
      new Set(saved).size === options.length && saved.every((option) => options.includes(option))) {
    return saved;
  }
  return shuffle(options);
}

// Szenariofragen tragen stabile Options-IDs; die Anzeige-Reihenfolge wird pro Sitzung
// gemischt und im Entwurf persistiert, damit Weiterblättern die Reihenfolge erhält.
function restoreOptionOrderById(options, savedIds) {
  const ids = options.map((option) => option.id);
  if (Array.isArray(savedIds) && savedIds.length === ids.length &&
      new Set(savedIds).size === ids.length && savedIds.every((id) => ids.includes(id))) {
    const byId = new Map(options.map((option) => [option.id, option]));
    return savedIds.map((id) => byId.get(id));
  }
  return shuffle(options);
}

// ---------- Neue Vokabel kennenlernen (Karteikarte, keine Abfrage) ----------
// Wird nur beim allerersten Kontakt mit einer Vokabel gezeigt (siehe learn.js buildQueue).
// Keine Antwortoptionen, keine Wertung, keine Sicherheitsabfrage — nur ansehen und weiter.
// Die eigentliche, aktiv abgefragte Vokabel-im-Kontext-Übung (renderVocabulary) folgt erst
// beim nächsten fälligen SM-2-Kontakt.

function renderVocabularyIntro(container, content, elapsed, onAnswered, draft) {
  const card = el("div", { class: "item-card vocab-intro-card" });
  card.appendChild(el("h2", { class: "vocab-intro-term", text: content.term, attrs: { lang: "en" } }));
  const meta = renderItemMetaPills(content, { isIntro: true });
  if (meta) card.appendChild(meta);
  const exampleSentence = content.clozeSentence.replace("____", content.term);
  card.appendChild(el("p", { class: "example-sentence" }, [el("strong", { text: "Beispiel: " }), el("span", { text: exampleSentence, attrs: { lang: "en" } })]));
  card.appendChild(el("p", {}, [el("strong", { text: "Deutsch: " }), document.createTextNode(content.germanExplanation)]));
  card.appendChild(el("p", {}, [el("strong", { text: "Salesforce-Kontext: " }), document.createTextNode(content.salesforceContext)]));
  card.appendChild(el("p", { class: "memory-hook" }, [el("strong", { text: "Merksatz: " }), document.createTextNode(content.memoryHook)]));
  if (content.confusableTerms?.length) {
    card.appendChild(renderConfusables(content));
  }
  card.appendChild(el("p", { class: "item-hint", text: "In einer der nächsten Einheiten fragt dich der Trainer diese Vokabel ab." }));

  const continueBtn = el("button", { class: "primary-btn", text: "Verstanden, weiter", attrs: { type: "button" } });
  continueBtn.addEventListener(
    "click",
    () => {
      continueBtn.disabled = true;
      const responseTimeMs = elapsed();
      onAnswered({ correct: true, confidence: null, responseTimeMs });
    },
    { once: true }
  );
  const fastTrackBtn = el("button", {
    class: "secondary-btn",
    text: "Kenne ich, direkt abfragen",
    attrs: { type: "button" }
  });
  fastTrackBtn.addEventListener(
    "click",
    () => {
      clear(container);
      draft.update({ fastTracked: true });
      renderVocabulary(container, content, elapsed, (result) =>
        onAnswered({ ...result, fastTracked: true }), draft);
      focusContent(container.querySelector("h2"));
    },
    { once: true }
  );
  card.appendChild(el("div", { class: "quiz-actions" }, [continueBtn, fastTrackBtn]));
  bindItemShortcuts(card, () => ({ onEnter: () => triggerContinueShortcut(card), onSpace: () => triggerContinueShortcut(card) }));
  container.appendChild(card);
}

function markOptionState(btn, isCorrect, isChosenWrong) {
  if (isCorrect) {
    btn.classList.add("option-correct");
    btn.appendChild(el("span", { class: "option-result-tag", attrs: { lang: "de" } }, withIcon("check", "Richtig")));
  } else if (isChosenWrong) {
    btn.classList.add("option-incorrect");
    btn.appendChild(el("span", { class: "option-result-tag", attrs: { lang: "de" } }, withIcon("cross", "Falsch gewählt")));
  }
}

// Single-Choice-Optionen als Radiogruppe: role=radio, aria-checked, Roving-Tabindex und Pfeiltasten.
function setupRadioGroup(wrap, buttons, getAnswered) {
  wrap.setAttribute("role", "radiogroup");
  buttons.forEach((btn, idx) => {
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", "false");
    btn.tabIndex = idx === 0 ? 0 : -1;
  });
  wrap.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step || getAnswered()) return;
    const enabled = buttons.filter((btn) => !btn.disabled);
    if (!enabled.length) return;
    event.preventDefault();
    const current = enabled.indexOf(document.activeElement);
    const next = enabled[(current + step + enabled.length) % enabled.length];
    next.focus();
    next.click();
  });
}

// ---------- Vokabel im Kontext ----------

function bindItemShortcuts(root, getHandlers) {
  root.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
        document.querySelector("dialog[open]")) return;
    const target = event.target;
    const onOptionInput = target.matches(".fall-option-input");
    if (target.matches("input, textarea, select, [contenteditable]") && !onOptionInput) return;

    const handlers = getHandlers();
    const nativeAction = target.closest("button, a, summary, input");
    if (/^[1-9]$/.test(event.key)) {
      if (handlers.onNumber?.(Number(event.key))) event.preventDefault();
    } else if (/^[ds]$/i.test(event.key) && !nativeAction) {
      const selector = event.key.toLowerCase() === "d" ? ".translation-toggle" : ".language-slip-btn";
      const button = root.querySelector(selector);
      if (button && !button.disabled) {
        event.preventDefault();
        button.click();
      }
    } else if (!nativeAction && event.key === "Enter") {
      if (handlers.onEnter?.()) event.preventDefault();
    } else if (!nativeAction && event.key === " ") {
      if (handlers.onSpace?.()) event.preventDefault();
    }
  });
}

export function addOptionKeycap(btn, idx) {
  if (idx < 9) btn.prepend(el("kbd", { class: "keycap", text: String(idx + 1), attrs: { "aria-hidden": "true" } }));
}

function renderVocabulary(container, content, elapsed, onAnswered, draft) {
  const card = el("div", { class: "item-card" });
  card.appendChild(el("h2", { class: "item-title", text: "Vokabel im Kontext" }));
  const meta = renderItemMetaPills(content);
  if (meta) card.appendChild(meta);
  card.appendChild(el("p", { class: "item-cloze", text: content.clozeSentence, attrs: { lang: "en" } }));

  const optionsWrap = el("div", { class: "item-options", attrs: { "aria-label": "Antwortoptionen" } });
  let answered = false;
  let chosenOption = null;
  let chosenBtn = null;

  const submitBtn = el("button", {
    class: "primary-btn",
    text: "Prüfen",
    attrs: { type: "button", disabled: "" }
  });

  const options = restoreOptionOrder(content.options, draft.data.optionOrder);
  function select(btn, opt) {
    chosenOption = opt;
    chosenBtn = btn;
    for (const option of optButtons) {
      const selected = option === btn;
      option.classList.toggle("option-selected", selected);
      option.setAttribute("aria-checked", String(selected));
      option.tabIndex = selected ? 0 : -1;
    }
    submitBtn.disabled = false;
  }
  const optButtons = options.map((opt, idx) => {
    const btn = el("button", { class: "option-btn", attrs: { type: "button", lang: "en" } }, [
      el("span", { class: "option-text", text: opt })
    ]);
    addOptionKeycap(btn, idx);
    btn.dataset.option = opt;
    btn.addEventListener("click", () => {
      if (answered) return;
      select(btn, opt);
      draft.update({ selected: opt, optionOrder: options });
    });
    optionsWrap.appendChild(btn);
    return btn;
  });
  setupRadioGroup(optionsWrap, optButtons, () => answered);

  submitBtn.addEventListener("click", () => {
    if (answered || chosenOption == null) return;
    answered = true;
    submitBtn.disabled = true;
    submitBtn.hidden = true;
    const correct = chosenOption === content.correctOption;
    [...optionsWrap.children].forEach((b) => {
      b.disabled = true;
      markOptionState(b, b.dataset.option === content.correctOption, !correct && b === chosenBtn);
    });
    showVocabExplanation(card, content, correct, elapsed, onAnswered, draft);
  });

  bindItemShortcuts(card, () => ({
    onNumber: (n) => {
      if (!answered && n <= optButtons.length) { optButtons[n - 1].click(); return true; }
      if (answered) return triggerConfidenceShortcut(card, n);
      return false;
    },
    onEnter: () => {
      if (!answered && !submitBtn.disabled) { submitBtn.click(); return true; }
      return triggerContinueShortcut(card);
    }
  }));

  card.appendChild(optionsWrap);
  card.appendChild(submitBtn);
  container.appendChild(card);
  const savedButton = optButtons.find((btn) => btn.dataset.option === draft.data.selected);
  if (savedButton) {
    select(savedButton, draft.data.selected);
    if (draft.data.checked) submitBtn.click();
  }
}

function showVocabExplanation(card, content, correct, elapsed, onAnswered, draft) {
  const panel = el("div", { class: "explanation-panel" });
  panel.appendChild(el("p", { class: correct ? "result-correct" : "result-incorrect", text: correct ? "Richtig" : "Nicht ganz" }));
  if (!correct) {
    panel.appendChild(el("p", {}, [
      el("strong", { text: "Richtige Antwort: " }),
      el("span", { text: content.correctOption, attrs: { lang: "en" } })
    ]));
  }
  panel.appendChild(el("p", {}, [el("strong", { text: "Erklärung: " }), document.createTextNode(content.germanExplanation)]));
  panel.appendChild(el("p", {}, [el("strong", { text: "Salesforce-Kontext: " }), document.createTextNode(content.salesforceContext)]));
  panel.appendChild(el("p", { class: "memory-hook" }, [el("strong", { text: "Merksatz: " }), document.createTextNode(content.memoryHook)]));
  if (content.confusableTerms?.length) {
    panel.appendChild(renderConfusables(content));
  }
  card.appendChild(panel);
  appendConfidenceAndContinue(card, content, correct, elapsed, onAnswered, {
    draft, showConfidence: state.progressByContentId.has(content.id)
  });
}

// ---------- Definitions-Matching ----------

function triggerConfidenceShortcut(root, n) {
  if (n < 1 || n > 3) return false;
  const btn = root.querySelector(`.confidence-btn:nth-of-type(${n})`);
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

function triggerContinueShortcut(root) {
  const btn = root.querySelector(".confidence-wrap .primary-btn, .fall-next-row .primary-btn, .vocab-intro-card .primary-btn");
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

function renderDefinition(container, content, elapsed, onAnswered, draft) {
  const card = el("div", { class: "item-card" });
  card.appendChild(el("h2", { class: "item-title", text: "Definitions-Matching" }));
  const meta = renderItemMetaPills(content);
  if (meta) card.appendChild(meta);
  card.appendChild(el("p", { class: "item-term", text: content.term, attrs: { lang: "en" } }));
  card.appendChild(el("p", { class: "item-hint" }, [
    document.createTextNode("Wähle die passende Definition"),
    el("span", { class: "pointer-fine-only", text: " (auch mit Tasten 1–4 oder Tab + Enter bedienbar)" }),
    document.createTextNode(".")
  ]));

  const allDefs = restoreOptionOrder([content.definition, ...content.distractorDefinitions], draft.data.optionOrder);
  const optionsWrap = el("div", { class: "item-options item-options-list", attrs: { "aria-label": "Definitionen" } });
  let answered = false;
  let chosenDef = null;
  let chosenBtn = null;

  const submitBtn = el("button", {
    class: "primary-btn",
    text: "Prüfen",
    attrs: { type: "button", disabled: "" }
  });

  function select(btn, definition) {
    chosenDef = definition;
    chosenBtn = btn;
    for (const option of optButtons) {
      const selected = option === btn;
      option.classList.toggle("option-selected", selected);
      option.setAttribute("aria-checked", String(selected));
      option.tabIndex = selected ? 0 : -1;
    }
    submitBtn.disabled = false;
  }
  const optButtons = allDefs.map((defText, idx) => {
    const btn = el("button", { class: "option-btn option-btn-wide", attrs: { type: "button", lang: "en" } }, [
      el("span", { class: "option-text", text: defText })
    ]);
    addOptionKeycap(btn, idx);
    btn.dataset.option = defText;
    btn.addEventListener("click", () => {
      if (answered) return;
      select(btn, defText);
      draft.update({ selected: defText, optionOrder: allDefs });
    });
    optionsWrap.appendChild(btn);
    return btn;
  });
  setupRadioGroup(optionsWrap, optButtons, () => answered);

  submitBtn.addEventListener("click", () => {
    if (answered || chosenDef == null) return;
    answered = true;
    submitBtn.disabled = true;
    submitBtn.hidden = true;
    const correct = chosenDef === content.definition;
    [...optionsWrap.children].forEach((b) => {
      b.disabled = true;
      markOptionState(b, b.dataset.option === content.definition, !correct && b === chosenBtn);
    });

    const panel = el("div", { class: "explanation-panel" });
    panel.appendChild(el("p", { class: correct ? "result-correct" : "result-incorrect", text: correct ? "Richtig" : "Nicht ganz" }));
    if (!correct) {
      panel.appendChild(el("p", {}, [
        el("strong", { text: "Richtige Definition: " }),
        el("span", { text: content.definition, attrs: { lang: "en" } })
      ]));
    }
    panel.appendChild(el("p", {}, [el("strong", { text: "Erklärung: " }), document.createTextNode(content.germanExplanation)]));
    card.appendChild(panel);
    appendConfidenceAndContinue(card, content, correct, elapsed, onAnswered, {
      draft, showConfidence: state.progressByContentId.has(content.id)
    });
  });

  bindItemShortcuts(card, () => ({
    onNumber: (n) => {
      if (!answered && n <= optButtons.length) { optButtons[n - 1].click(); return true; }
      if (answered) return triggerConfidenceShortcut(card, n);
      return false;
    },
    onEnter: () => {
      if (!answered && !submitBtn.disabled) { submitBtn.click(); return true; }
      return triggerContinueShortcut(card);
    }
  }));

  card.appendChild(optionsWrap);
  card.appendChild(submitBtn);
  container.appendChild(card);
  const savedButton = optButtons.find((btn) => btn.dataset.option === draft.data.selected);
  if (savedButton) {
    select(savedButton, draft.data.selected);
    if (draft.data.checked) submitBtn.click();
  }
}

// ---------- Szenario-Frage (auch als Baustein für Reading-Passagen) ----------

/**
 * @param {HTMLElement} container
 * @param {object} questionContent
 * @param {{disclaimerAlreadyShown?: boolean, skipConfidence?: boolean}} opts
 *   skipConfidence: true, wenn diese Frage nur eine Teilfrage einer Reading-Passage ist —
 *   dann wird hier keine eigene Sicherheitsabfrage gezeigt (das übernimmt die Passage als Ganzes),
 *   sondern nur ein einfacher "Weiter"-Button, der direkt {correct} zurückmeldet.
 */
let fallakteCounter = 0;

function optionLetter(idx) {
  return String.fromCharCode(65 + idx);
}

function signalWordPattern(analysis = []) {
  const phrases = new Set();
  for (const note of analysis) {
    // Verwende ausformulierte Zitate aus den Lerninhalten. Manche kurze
    // Sprachhinweise bestehen nur aus dem englischen Ausdruck selbst.
    const quotes = [...note.matchAll(/"([^"]+)"|„([^“]+)“|“([^”]+)”|‘([^’]+)’|(?<!\p{L})'(.+?)'(?!\p{L})/gu)];
    for (const quote of quotes) phrases.add(quote.slice(1).find(Boolean));
    if (!quotes.length) phrases.add(note.trim());
  }
  const alternatives = [...phrases].filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((phrase) => phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return alternatives.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})(?![\\p{L}\\p{N}])`, "giu")
    : null;
}

function renderSignalMarks(target, text, pattern) {
  if (!pattern) return;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return;
  let end = 0;
  const parts = [];
  for (const match of matches) {
    parts.push(text.slice(end, match.index), el("mark", { class: "fall-signal-mark", text: match[0] }));
    end = match.index + match[0].length;
  }
  target.replaceChildren(...parts, text.slice(end));
}

function renderInteractiveScenario(parent, text) {
  const scenarioEl = el("p", { class: "item-scenario", text, attrs: { lang: "en" } });
  const bar = el("div", { class: "scenario-highlight-bar" });
  const toggleBtn = el("button", {
    class: "secondary-btn scenario-highlight-toggle",
    text: "Signalwörter markieren",
    attrs: { type: "button", "aria-pressed": "false" }
  });
  const hint = el("span", {
    class: "scenario-highlight-hint",
    text: "Klicke auf Begriffe im Text, um Bedingungen hervorzuheben.",
    attrs: { hidden: "" }
  });

  let active = false;
  let pattern = null;
  const markedIndices = new Set();

  function renderTokens() {
    if (!active) {
      scenarioEl.textContent = text;
      renderSignalMarks(scenarioEl, text, pattern);
      return;
    }
    clear(scenarioEl);
    const matches = pattern ? [...text.matchAll(pattern)] : [];
    let offset = 0;
    const parts = text.split(/(\s+)/);
    parts.forEach((part, idx) => {
      const start = offset;
      offset += part.length;
      if (!part) return;
      if (/^\s+$/.test(part)) {
        scenarioEl.appendChild(document.createTextNode(part));
        return;
      }
      const isMarked = markedIndices.has(idx);
      const tokenBtn = el("button", {
        class: isMarked ? "scenario-token scenario-token-marked" : "scenario-token",
        text: part,
        attrs: { type: "button", "aria-pressed": String(isMarked), lang: "en" }
      });
      if (matches.some((match) => match.index < offset && match.index + match[0].length > start)) {
        tokenBtn.classList.add("fall-signal-mark");
      }
      tokenBtn.addEventListener("click", () => {
        if (markedIndices.has(idx)) markedIndices.delete(idx);
        else markedIndices.add(idx);
        const nowMarked = markedIndices.has(idx);
        tokenBtn.classList.toggle("scenario-token-marked", nowMarked);
        tokenBtn.setAttribute("aria-pressed", String(nowMarked));
      });
      scenarioEl.appendChild(tokenBtn);
    });
  }

  toggleBtn.addEventListener("click", () => {
    active = !active;
    toggleBtn.setAttribute("aria-pressed", String(active));
    toggleBtn.textContent = active ? "Markiermodus beenden" : "Signalwörter markieren";
    hint.hidden = !active;
    renderTokens();
  });

  bar.append(toggleBtn, hint);
  parent.append(collapsibleCase(scenarioEl, bar));
  return (analysis) => {
    pattern = signalWordPattern(analysis);
    renderTokens();
  };
}

function renderQuestion(container, questionContent, opts, elapsed, onAnswered, draft) {
  fallakteCounter += 1;
  const instanceName = `fall-q-${fallakteCounter}`;
  const isMulti = questionContent.type === "multiple-select";
  const card = el("div", { class: opts.embedded ? "passage-subquestion fallakte-embedded" : "fallakte" });
  const brief = opts.embedded ? card : el("div", { class: "fallakte-brief" });
  const response = opts.embedded ? card : el("div", { class: "fallakte-response" });
  let revealScenarioSignals = opts.revealScenarioSignals;

  if (!opts.embedded) {
    const domain = domainMap().get(questionContent.examDomainId);
    const sourceParts = [domain?.name, questionContent.cefr ? `Englisch ${questionContent.cefr}` : ""].filter(Boolean);
    card.appendChild(el("header", { class: "fallakte-head" }, [
      el("h2", { class: "fallakte-step", text: "Szenariofrage" }),
      sourceParts.length ? el("p", { class: "fallakte-source", text: sourceParts.join(" · ") }) : null
    ]));
    card.appendChild(el("div", { class: "fallakte-layout" }, [brief, response]));
  } else {
    const headingText = opts.subTotal > 1 ? `Teilfrage ${opts.subIndex + 1} von ${opts.subTotal}` : "Szenario-Frage";
    card.appendChild(el("h3", { class: "fallakte-heading", text: headingText }));
  }

  if (!opts.disclaimerAlreadyShown) {
    if (questionContent.scenario) {
      revealScenarioSignals = renderInteractiveScenario(brief, questionContent.scenario);
      if (questionContent.scenarioDe) brief.appendChild(scenarioTranslation(questionContent.scenarioDe));
    }
  }
  const questionText = questionContent.questionText || questionContent.text;
  const question = el("p", {
    class: "fallakte-question",
    text: questionText,
    attrs: { lang: "en" }
  });
  brief.appendChild(question);
  if (!opts.disclaimerAlreadyShown) brief.appendChild(disclaimerNote());

  if (questionContent.questionTextDe) {
    const deText = el("p", {
      class: "item-question-de",
      text: questionContent.questionTextDe,
      attrs: { lang: "de", hidden: "" }
    });
    const deToggle = el("button", {
      class: "secondary-btn translation-toggle",
      attrs: { type: "button", "aria-expanded": "false" }
    }, [
      el("kbd", { class: "keycap", text: "D", attrs: { "aria-hidden": "true" } }),
      document.createTextNode(" Deutsch anzeigen")
    ]);
    deToggle.addEventListener("click", () => {
      const show = deText.hidden;
      deText.hidden = !show;
      deToggle.replaceChildren(
        el("kbd", { class: "keycap", text: "D", attrs: { "aria-hidden": "true" } }),
        document.createTextNode(show ? " Deutsch ausblenden" : " Deutsch anzeigen")
      );
      deToggle.setAttribute("aria-expanded", String(show));
    });
    brief.append(deToggle, deText);
  }
  brief.appendChild(readingHelp({
    type: questionContent.type, text: questionText, scenario: opts.scenario ?? questionContent.scenario
  }));

  if (isMulti) {
    response.appendChild(el("p", { class: "item-hint", text: "Mehrfachauswahl: Wähle alle zutreffenden Antworten." }));
  }

  const fieldset = el("fieldset", { class: "fall-options" }, [
    el("legend", { class: "visually-hidden", text: "Antwort auswählen" })
  ]);
  const options = restoreOptionOrderById(questionContent.options, draft.data.optionOrder);
  const savedSelection = Array.isArray(draft.data.selected) ? draft.data.selected : [];
  const selected = new Set(options.filter((option) => savedSelection.includes(option.id)).map((option) => option.id));
  let answered = false;

  const error = el("p", { class: "fall-error", attrs: { role: "alert" } });
  error.hidden = true;

  const optRows = options.map((opt, idx) => {
    const input = el("input", {
      class: isMulti ? "fall-option-input fall-option-checkbox" : "fall-option-input",
      attrs: {
        type: isMulti ? "checkbox" : "radio",
        name: instanceName,
        value: opt.id
      }
    });
    const row = el("label", {
      class: "fall-option",
      attrs: { "data-opt-id": opt.id }
    }, [
      input,
      el("span", { class: "fall-option-letter", text: optionLetter(idx), attrs: { "aria-hidden": "true" } }),
      el("span", { class: "fall-option-text", text: opt.text, attrs: { lang: "en" } })
    ]);
    input.checked = selected.has(opt.id);
    input.addEventListener("change", () => {
      if (answered) return;
      if (isMulti) {
        if (input.checked) selected.add(opt.id);
        else selected.delete(opt.id);
      } else {
        selected.clear();
        if (input.checked) selected.add(opt.id);
      }
      submitBtn.disabled = selected.size === 0;
      error.hidden = true;
      draft.update({ selected: [...selected], optionOrder: options.map((option) => option.id) });
    });
    fieldset.appendChild(row);
    return { input, row, opt };
  });
  response.append(fieldset, error);

  const submitBtn = el("button", {
    class: "primary-btn fall-check-btn",
    text: isMulti ? "Antwort abgeben" : "Antwort prüfen",
    attrs: { type: "button", disabled: "" }
  });
  submitBtn.disabled = selected.size === 0;
  const actionsWrap = el("div", { class: "fall-actions" }, [submitBtn]);
  submitBtn.addEventListener("click", () => submit());
  response.appendChild(actionsWrap);

  const shortcutScope = card;
  const shortcuts = {
    onNumber: (n) => {
      if (!answered && n <= optRows.length) {
        const entry = optRows[n - 1];
        entry.input.click();
        return true;
      }
      if (answered && !opts.skipConfidence) return triggerConfidenceShortcut(shortcutScope, n);
      return false;
    },
    onEnter: () => {
      if (!answered) { submit(); return true; }
      return triggerContinueShortcut(shortcutScope);
    }
  };
  // Eingebettete Teilfragen binden nicht selbst: Die Lesepassage hört einmal für alle.
  if (!opts.embedded) bindItemShortcuts(shortcutScope, () => shortcuts);

  function submit() {
    if (answered) return;
    if (selected.size === 0) {
      error.textContent = isMulti ? "Wähle mindestens eine Antwort." : "Wähle eine Antwort.";
      error.hidden = false;
      optRows[0]?.input.focus();
      return;
    }
    answered = true;
    error.hidden = true;
    actionsWrap.hidden = true;
    renderSignalMarks(question, questionText, signalWordPattern(questionContent.signalWordAnalysis));
    revealScenarioSignals?.(questionContent.signalWordAnalysis);

    const correctIds = new Set(options.filter((o) => o.correct).map((o) => o.id));
    const correct =
      correctIds.size === selected.size && [...correctIds].every((id) => selected.has(id));

    for (const { input, row, opt } of optRows) {
      input.disabled = true;
      const isChosenWrong = !opt.correct && selected.has(opt.id);
      if (opt.correct) {
        row.classList.add("fall-option-correct");
        row.appendChild(el("span", { class: "fall-option-tag fall-option-tag-correct" }, withIcon("check", "Richtig")));
      } else if (isChosenWrong) {
        row.classList.add("fall-option-wrong");
        row.appendChild(el("span", { class: "fall-option-tag fall-option-tag-wrong" }, withIcon("cross", "Deine Wahl")));
      }
    }

    const correctLabels = options
      .map((opt, idx) => (opt.correct ? `${optionLetter(idx)} · ${opt.text}` : null))
      .filter(Boolean);

    const resolution = el("div", { class: "fall-resolution" });
    const verdict = el("p", { class: "fall-verdict", attrs: { tabindex: "-1" } }, [
      el("span", {
        class: `fall-option-tag ${correct ? "fall-option-tag-correct" : "fall-option-tag-wrong"}`
      }, correct ? withIcon("check", "Richtig") : withIcon("cross", "Nicht ganz")),
      el("span", {
        class: "fall-verdict-answer",
        text: ` ${correctLabels.length > 1 ? "Richtige Antworten" : "Richtige Antwort"}: ${correctLabels.join(" / ")}`
      })
    ]);
    resolution.appendChild(verdict);

    if (questionContent.germanExplanation) {
      resolution.appendChild(el("h3", { class: "fall-why-heading", text: "Warum diese Antwort?" }));
      resolution.appendChild(el("p", { text: questionContent.germanExplanation }));
    }

    if (questionContent.signalWordAnalysis?.length) {
      const sig = el("div", { class: "fall-language-note" });
      sig.appendChild(el("strong", { text: "Sprachhinweis:" }));
      const list = el("ul", { class: "fall-signal-list" });
      questionContent.signalWordAnalysis.forEach((s) => list.appendChild(el("li", { text: s })));
      sig.appendChild(list);
      resolution.appendChild(sig);
    }

    const details = el("details", { class: "explanation-details" }, [
      el("summary", { text: `Alle Antwortoptionen im Detail (${options.length})` })
    ]);
    options.forEach((opt, idx) => {
      details.appendChild(el("p", { class: "option-explanation" }, [
        el("span", { class: opt.correct ? "option-verdict-correct" : "option-verdict-wrong" }, [
          icon(opt.correct ? "check" : "cross", { size: 14 }),
          visuallyHidden(opt.correct ? "Richtig: " : "Falsch: ")
        ]),
        el("strong", { text: `${optionLetter(idx)}. ${opt.text}`, attrs: { lang: "en" } }),
        ...(opt.explanation ? [el("br"), document.createTextNode(opt.explanation)] : [])
      ]));
    });
    // Ohne Erläuterungen würde der Aufklapper nur die Antworten von oben wiederholen.
    if (options.some((opt) => opt.explanation)) resolution.appendChild(details);
    card.appendChild(resolution);

    if (opts.skipConfidence) {
      draft.update({ checked: true });
      const bar = el("div", { class: "fall-next-row" });
      const continueBtn = el("button", { class: "primary-btn", text: "Weiter", attrs: { type: "button" } });
      continueBtn.addEventListener(
        "click",
        () => {
          continueBtn.disabled = true;
          onAnswered({ correct });
        },
        { once: true }
      );
      bar.appendChild(continueBtn);
      card.appendChild(bar);
      focusContent(verdict);
    } else {
      appendConfidenceAndContinue(card, questionContent, correct, elapsed, onAnswered, { draft });
      focusContent(verdict);
    }
  }

  container.appendChild(card);
  if (draft.data.checked && selected.size) submit();
  return shortcuts;
}

/** Fall-Text, aufgeklappt. Einklappen lässt er sich nur in der einspaltigen Ansicht (siehe styles.css). */
export function collapsibleCase(...content) {
  return el("details", { class: "case-text", attrs: { open: "" } }, [el("summary", { text: "Fall" }), ...content]);
}

/** Deutsche Fassung des Lesetextes, zunächst zugeklappt. */
export function scenarioTranslation(text) {
  return el("details", { class: "text-details" }, [
    el("summary", { text: "Lesetext auf Deutsch" }),
    el("p", { class: "item-question-de", text, attrs: { lang: "de" } })
  ]);
}

// ---------- Reading-Passage (Szenario + eine oder mehrere Fragen nacheinander) ----------

function renderReadingPassage(container, content, item, elapsed, onAnswered, draft) {
  const wrap = el("div", { class: "fallakte" });
  const domain = domainMap().get(content.examDomainId);
  const source = [domain?.name, content.cefr ? `Englisch ${content.cefr}` : ""].filter(Boolean).join(" · ");
  wrap.appendChild(el("header", { class: "fallakte-head" }, [
    el("h2", { class: "fallakte-step", text: "Lesepassage" }),
    source ? el("p", { class: "fallakte-source", text: source }) : null
  ]));
  const brief = el("div", { class: "fallakte-brief" });
  const revealScenarioSignals = renderInteractiveScenario(brief, content.scenario);
  if (content.scenarioDe) brief.appendChild(scenarioTranslation(content.scenarioDe));
  brief.appendChild(disclaimerNote());

  const recapList = el("ul", { class: "passage-recap", attrs: { hidden: "", "aria-live": "polite" } });
  brief.appendChild(recapList);

  const questions = content.questions || [];
  const results = Array.isArray(draft.data.results)
    ? draft.data.results.slice(0, questions.length).filter((result) => typeof result === "boolean")
    : [];
  let index = results.length;

  function appendRecap(correct, questionIndex) {
    const q = questions[questionIndex];
    recapList.hidden = false;
    recapList.appendChild(el("li", { class: correct ? "recap-correct" : "recap-incorrect" }, [
      el("strong", { text: `Teilfrage ${questionIndex + 1}: ${correct ? "richtig" : "nicht ganz"}` }),
      document.createTextNode(`: ${q.questionText || q.text}`)
    ]));
  }
  results.forEach(appendRecap);

  const questionHost = el("div", { class: "passage-question-host fallakte-response" });
  wrap.appendChild(el("div", { class: "fallakte-layout" }, [brief, questionHost]));
  container.appendChild(wrap);

  // Bei genau einer Teilfrage gehören deren Signalwörter mit zur Passage.
  // Abschlussbereich und Teilfrage-Auswertung müssen daher dasselbe Muster setzen,
  // sonst entfernt die Auswertung die Markierungen der Teilfrage wieder.
  const passageSignalAnalysis = questions.length === 1
    ? [...(content.signalWordAnalysis || []), ...(questions[0]?.signalWordAnalysis || [])]
    : content.signalWordAnalysis;

  function revealSignals(analysis) {
    revealScenarioSignals(questions.length === 1 ? passageSignalAnalysis : analysis);
  }

  // Ein Listener auf der ganzen Passage: Beim Öffnen und zwischen den Teilfragen liegt der Fokus
  // auf Überschriften außerhalb der Fragenkarte.
  let shortcuts = {
    onNumber: (n) => triggerConfidenceShortcut(wrap, n),
    onEnter: () => triggerContinueShortcut(wrap)
  };
  const confidenceShortcuts = shortcuts;
  bindItemShortcuts(wrap, () => shortcuts);

  function next() {
    if (index >= questions.length) {
      shortcuts = confidenceShortcuts;
      const allCorrect = results.every(Boolean);
      clear(questionHost);
      questionHost.hidden = true;
      revealSignals(content.signalWordAnalysis);
      const panel = el("div", { class: "fall-resolution" });
      panel.appendChild(el("p", {
        class: allCorrect ? "result-correct" : "result-incorrect",
        text: allCorrect ? "Alle Teilfragen richtig beantwortet." : "Passage abgeschlossen. Nicht alle Teilfragen waren richtig."
      }));
      if (content.signalWordAnalysis?.length) {
        const sig = el("div", { class: "signal-words" });
        sig.appendChild(el("strong", { text: "Signalwort-Analyse (gesamte Passage):" }));
        const list = el("ul");
        content.signalWordAnalysis.forEach((s) => list.appendChild(el("li", { text: s })));
        sig.appendChild(list);
        panel.appendChild(sig);
      }
      if (content.germanExplanation) {
        panel.appendChild(el("p", {}, [el("strong", { text: "Fachliche Erklärung: " }), document.createTextNode(content.germanExplanation)]));
      }
      wrap.appendChild(panel);
      appendConfidenceAndContinue(wrap, content, allCorrect, elapsed, onAnswered, { draft, partial: Boolean(item.partialPassage), answeredSubquestions: questions.length, totalSubquestions: item.fullQuestionCount || questions.length });
      return;
    }
    clear(questionHost);
    revealScenarioSignals();
    const q = questions[index];
    shortcuts = renderQuestion(questionHost, q, {
      disclaimerAlreadyShown: true,
      skipConfidence: true,
      embedded: true,
      scenario: content.scenario,
      revealScenarioSignals: revealSignals,
      subIndex: index,
      subTotal: questions.length
    }, elapsed, (result) => {
      results.push(result.correct);
      appendRecap(result.correct, index);
      index += 1;
      draft.update({ results, question: null });
      next();
      if (index < questions.length) focusContent(questionHost.querySelector("h3"));
    }, itemDraft(draft.data.question || {}, (question) => draft.update({ question })));
  }

  next();
}

// Die einzelnen Teilfragen einer Reading-Passage zeigen (skipConfidence) keine eigene
// Sicherheitsabfrage — nur ein einfacher "Weiter"-Button. Die Sicherheitsabfrage und der
// Aufruf von onAnswered (mit Confidence/Bearbeitungszeit) erfolgen erst einmalig am Ende
// der gesamten Passage.

// ---------- Gemeinsame Sicherheitsabfrage + Weiter-Button ----------

const CONFIDENCE_LEVELS = [
  { key: "1", label: "Geraten", value: 1 },
  { key: "2", label: "Unsicher", value: 3 },
  { key: "3", label: "Sicher", value: 5 }
];

function formatSm2Preview(existingProgress, correct, confidence, languageSlip = false) {
  const next = computeNextProgress(existingProgress || {}, { correct, confidence, languageSlip });
  if (languageSlip && !correct) {
    return next.intervalDays === 1
      ? "Wiederholung: morgen (Sprachfehler, Intervall bleibt)"
      : `Wiederholung: in ${next.intervalDays} Tagen (Sprachfehler, Intervall bleibt)`;
  }
  if (correct && confidence === 1) {
    return next.intervalDays === 1
      ? "Wiederholung: morgen (geraten, zählt nicht als gefestigt)"
      : `Wiederholung: in ${next.intervalDays} Tagen (geraten, zählt nicht als gefestigt)`;
  }
  if (next.flag === "relearn") return "Morgen erneut lernen";
  if (next.intervalDays === 1) {
    return next.flag === "later" ? "Wiederholung: morgen (vorgemerkt)" : "Nächste Wiederholung: morgen";
  }
  return `Nächste Wiederholung: in ${next.intervalDays} Tagen`;
}

function appendConfidenceAndContinue(host, content, correct, elapsed, onAnswered, { draft, showConfidence = true, partial = false, answeredSubquestions = null, totalSubquestions = null }) {
  const responseTimeMs = draft.data.responseTimeMs ?? elapsed();
  if (!draft.data.checked) draft.update({ checked: true, responseTimeMs, elapsedMs: elapsed() });
  const existingProgress = content?.id ? state.progressByContentId.get(content.id) || emptyProgress(content, "") : {};
  const wrap = el("div", { class: "confidence-wrap session-action-bar" });

  let chosen = showConfidence ? draft.data.confidence ?? null : null;
  let languageSlip = !correct && draft.data.languageSlip === true;

  const headerRow = el("div", { class: "confidence-header" });
  const label = "Wie sicher warst du dir? (optional)";
  if (showConfidence) {
    headerRow.appendChild(el("span", { class: "confidence-label", text: label }));
  }
  const sm2Preview = el("span", {
    class: "sm2-preview",
    text: formatSm2Preview(existingProgress, correct, chosen, languageSlip)
  });
  headerRow.appendChild(sm2Preview);
  wrap.appendChild(headerRow);

  if (!correct) {
    const slipWrap = el("div", { class: "language-slip-wrap" });
    const slipBtn = el("button", {
      class: `secondary-btn language-slip-btn${languageSlip ? " confidence-selected" : ""}`,
      attrs: { type: "button", "aria-pressed": String(languageSlip), "aria-describedby": "language-slip-hint" }
    }, [
      el("kbd", { class: "keycap", text: "S", attrs: { "aria-hidden": "true" } }),
      document.createTextNode(" Sprachfehler, nicht Fachfehler")
    ]);
    const slipHint = el("span", {
      class: "language-slip-hint",
      text: "Wähle das, wenn du nur ein englisches Wort überlesen hast. Der Wiederholungsabstand bleibt dann gleich.",
      attrs: { id: "language-slip-hint" }
    });
    slipBtn.addEventListener("click", () => {
      languageSlip = !languageSlip;
      draft.update({ languageSlip });
      slipBtn.classList.toggle("confidence-selected", languageSlip);
      slipBtn.setAttribute("aria-pressed", String(languageSlip));
      sm2Preview.setAttribute("aria-live", "polite");
      sm2Preview.textContent = formatSm2Preview(existingProgress, correct, chosen, languageSlip);
    });
    slipWrap.append(slipBtn, slipHint);
    wrap.appendChild(slipWrap);
  }

  const controlsRow = el("div", { class: "confidence-controls-row" });
  if (showConfidence) {
    const scale = el("div", { class: "confidence-scale", attrs: { role: "group", "aria-label": label } });

    CONFIDENCE_LEVELS.forEach(({ key, label: text, value }) => {
      const b = el("button", {
        class: `confidence-btn${chosen === value ? " confidence-selected" : ""}`,
        attrs: {
          type: "button",
          "aria-pressed": String(chosen === value),
          "data-confidence": String(value),
          "aria-label": `${text} – Sicherheit ${key} von 3`
        }
      }, [
        el("kbd", { class: "keycap", text: key, attrs: { "aria-hidden": "true" } }),
        el("span", { text })
      ]);
      b.addEventListener("click", () => {
        chosen = chosen === value ? null : value;
        draft.update({ confidence: chosen });
        for (const button of scale.children) {
          const pressed = Number(button.dataset.confidence) === chosen;
          button.classList.toggle("confidence-selected", pressed);
          button.setAttribute("aria-pressed", String(pressed));
        }
        sm2Preview.setAttribute("aria-live", "polite");
        sm2Preview.textContent = formatSm2Preview(existingProgress, correct, chosen, languageSlip);
      });
      scale.appendChild(b);
    });
    controlsRow.appendChild(scale);
  }

  const continueBtn = el("button", {
    class: "primary-btn confidence-continue-btn",
    attrs: { type: "button" }
  }, [
    document.createTextNode("Weiter "),
    el("kbd", { class: "keycap", text: "↵", attrs: { "aria-hidden": "true" } })
  ]);
  continueBtn.addEventListener(
    "click",
    () => {
      continueBtn.disabled = true;
      onAnswered({ correct, confidence: chosen, responseTimeMs, languageSlip, ...(partial && { partial: true, answeredSubquestions, totalSubquestions }) });
    },
    { once: true }
  );
  controlsRow.appendChild(continueBtn);
  wrap.appendChild(controlsRow);
  const directPanel = [...host.children].find((child) => child.classList?.contains("explanation-panel"));
  (directPanel || host).appendChild(wrap);
  focusContent(host.querySelector(".result-correct, .result-incorrect") || wrap.querySelector("span"));
}
