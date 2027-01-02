// views/examEnglish.js — Statische Referenzseite: Analyse des in den Salesforce-Zertifizierungsprüfungen
// verwendeten Englisch (Satzbau, Signalwörter, CEFR-Einordnung, Lesestrategie, seriöse Quellen).
// Bewusst ohne Filter/Interaktion — reiner Lesestoff, siehe Kapitel 4 der Recherchebasis
// (01_Recherchebasis_und_Content-Grundlage.md).

import { el, openDialog } from "../utils.js";

export async function render(container) {
  container.textContent = "";

  const wrap = el("div", { class: "exam-english-view" });
  wrap.appendChild(el("h1", { text: "Prüfungsenglisch" }));

  wrap.appendChild(
    el("p", {
      class: "item-hint",
      text:
        "Grundlage ist eine eigene Auswertung des offiziellen Salesforce Administrator Practice Tests " +
        "(developer.salesforce.com/files/ti/thi/THI-000393) und der Exam Outlines. Die Einstufung in B1 und B2 folgt " +
        "den Niveaubeschreibungen des Europarats (CEFR). Abgerufen am 15.08.2026."
    })
  );

  wrap.appendChild(section1());
  wrap.appendChild(section2());
  wrap.appendChild(section3());
  wrap.appendChild(section4());
  wrap.appendChild(section5());
  wrap.appendChild(section6());

  container.appendChild(wrap);
}

/** Öffnet den Leitfaden Prüfungsenglisch als modalen Dialog. */
export function openExamEnglishModal(returnFocusEl, closeLabel = "Schließen") {
  const closeBtn = el("button", { class: "primary-btn", text: closeLabel, attrs: { type: "button" } });
  const contentHost = el("div", { class: "modal-ref-body" });
  const dialog = el("dialog", {
    class: "modal-box modal-box-wide",
    attrs: { "aria-label": "Leitfaden: Prüfungsenglisch" }
  }, [el("div", { class: "modal-ref-header" }, [closeBtn]), contentHost]);
  render(contentHost);
  closeBtn.addEventListener("click", () => dialog.close());
  openDialog(dialog, { returnFocusEl });
  closeBtn.focus();
}

function card(titleText) {
  const c = el("div", { class: "card" });
  c.appendChild(el("h2", { text: titleText }));
  return c;
}

function en(text) {
  return el("span", { text, attrs: { lang: "en" } });
}

function mixedNodes(parts) {
  return parts.map((p) => (typeof p === "string" ? document.createTextNode(p) : p));
}

function bullets(items, { englishTerms = false } = {}) {
  const list = el("ul");
  items.forEach(({ term, text, parts }) => {
    const li = el("li");
    if (term) {
      li.appendChild(el("strong", { text: term, ...(englishTerms && { attrs: { lang: "en" } }) }));
      li.appendChild(document.createTextNode(": "));
    }
    if (parts) {
      mixedNodes(parts).forEach((n) => li.appendChild(n));
    } else if (text) {
      li.appendChild(document.createTextNode(text));
    }
    list.appendChild(li);
  });
  return list;
}

function section1() {
  const c = card("1. Aufbau der Szenariofragen");
  c.appendChild(
    el("p", {
      text:
        "Fast jede Szenariofrage besteht aus zwei Sätzen: Der erste beschreibt die Lage, der zweite stellt die Frage. " +
        "So sieht das im offiziellen Practice Test aus:"
    })
  );

  const quote = el("div", { class: "item-scenario" });
  quote.appendChild(
    el("p", {
      text:
        "„A sales manager from Universal Containers wants to assign leads that come in from its website to queues. " +
        "What standard process can the app builder recommend?“",
      attrs: { lang: "en" }
    })
  );
  c.appendChild(quote);

  c.appendChild(
    el("p", { class: "item-hint" }, mixedNodes([
      "Antwortoptionen u. a.: „",
      en("Create a lead assignment rule that sort leads into queues."),
      "“ (richtig) · „",
      en("Create a manual process…"),
      "“ · „",
      en("Create an Apex class…"),
      "“ · „",
      en("Create a default lead owner…"),
      "“"
    ]))
  );

  c.appendChild(el("h3", { text: "Was in welchem Satz steht" }));
  c.appendChild(
    bullets([
      {
        term: "Satz 1, die Lage",
        parts: [
          "eine erfundene Firma (meist „", en("Universal Containers"), "“), eine Rolle und ein Wunsch oder Problem („",
          en("wants to…"), "“, „", en("needs to…"), "“, „", en("is concerned that…"), "“)."
        ]
      },
      {
        term: "Satz 2, die Frage",
        parts: [
          "fragt direkt nach der Lösung („", en("What standard process…"), "“, „",
          en("Which two…"), "“, „", en("What should the administrator recommend?"), "“)."
        ]
      }
    ])
  );

  c.appendChild(
    el("p", {
      text:
        "Alle Antwortoptionen sind fast gleich gebaut und unterscheiden sich nur im Fachbegriff. Wer den Begriff " +
        "sicher erkennt, findet die Antwort deshalb auch ohne perfektes Englisch."
    })
  );
  return c;
}

function section2() {
  const c = card("2. Wiederkehrende Formulierungen und ihre Fallen");
  const wrap = el("div", { class: "signal-words" });
  wrap.appendChild(
    bullets([
      {
        term: "given a scenario",
        text: "Es folgt eine Situation. Du sollst dein Wissen darauf anwenden; die Definition allein reicht nicht."
      },
      {
        term: "most appropriate / best solution / best practice",
        text: "Mehrere Optionen würden technisch funktionieren. Gesucht ist die, die Salesforce empfiehlt."
      },
      {
        term: "which two / select two / choose all that apply",
        text: "Mehrfachauswahl. Wer das überliest und nur eine Antwort ankreuzt, liegt automatisch falsch. Das übst du hier nur für den Administrator; Foundations-Fragen haben drei Antworten und eine richtige."
      },
      {
        term: "based on the requirement",
        text: "Verweist auf eine Anforderung, die weiter oben im Text steht. Markiere sie schon beim ersten Lesen."
      },
      {
        term: "ensure that",
        text: "Danach steht eine Bedingung, die die Lösung vollständig erfüllen muss. Eine Option, die sie nur meistens erfüllt, ist falsch."
      },
      {
        term: "without code / declaratively / without using Apex",
        text: "Schließt jede Lösung mit Code aus, auch wenn sie technisch richtig wäre. Solche Optionen stehen absichtlich dabei."
      },
      {
        term: "at least / no more than / up to",
        text: "Setzt eine genaue Unter- oder Obergrenze. Achte darauf, ob der Grenzwert selbst noch dazugehört."
      },
      {
        term: "identify / describe / determine",
        parts: [
          "Diese Verben stammen aus den Exam Outlines und zeigen, wie viel verlangt ist. Bei „",
          en("identify"), "“ musst du etwas wiedererkennen, bei „", en("determine"), "“ selbst ableiten und entscheiden."
        ]
      }
    ], { englishTerms: true })
  );
  c.appendChild(wrap);
  return c;
}

function section3() {
  const c = card("3. Negationen, Modalverben, Präpositionen");
  c.appendChild(
    bullets([
      {
        term: "Negationen",
        parts: [
          "„", en("should NOT"), "“, „", en("cannot be modified"), "“, „", en("is not recommended"),
          "“ stehen in Antwortoptionen oft erst am Satzende. Wer sie überliest, versteht das Gegenteil."
        ]
      },
      {
        term: "Modalverben, vom stärksten zum schwächsten",
        parts: [
          en("must"), " (zwingend), ", en("should"), " (empfohlen), ", en("can/could"),
          " (möglich). Daran erkennst du, ob die Frage nach einer Pflicht, der besten Lösung oder nur nach einer Möglichkeit fragt."
        ]
      },
      {
        term: "Präpositionen, die den Sinn ändern",
        parts: [
          "„", en("assigned to a queue"), "“ nennt das Ziel, „", en("assigned by a rule"),
          "“ den Auslöser. Bei Beziehungen zwischen Objekten zählt das genauso („",
          en("related to"), "“, „", en("child of"), "“, „", en("shared with"), "“)."
        ]
      }
    ])
  );
  return c;
}

function section4() {
  const c = card("4. Englisch-Niveau (CEFR): B1 und B2");
  c.appendChild(
    el("p", {
      text:
        "Die Stufen beschreiben, wie schwer der englische Text zu lesen ist. Nach diesen Merkmalen sind die " +
        "Inhalte in der App eingestuft:"
    })
  );

  c.appendChild(el("h3", { text: "B1: vertraute Themen in klarer Sprache" }));
  c.appendChild(
    bullets([
      { text: "einfache Sätze mit höchstens einem Nebensatz" },
      { text: "konkrete Fachbegriffe, die sich direkt übersetzen lassen (Lead, Account, Report, Field, User)" },
      { text: "eine direkte Frage mit höchstens einer Bedingung" }
    ])
  );

  c.appendChild(el("h3", { text: "B2: längere und abstraktere Fachtexte" }));
  c.appendChild(
    bullets([
      { text: "verschachtelte Sätze mit Bedingung, Ziel und Einschränkung" },
      { text: "abstrakte Begriffe aus mehreren Wörtern (Role Hierarchy, Sharing Rule, Cross-Object Formula, Order of Execution)" },
      { text: "mehrere plausible Antworten, von denen du alle bis auf die richtige ausschließen musst" }
    ])
  );

  c.appendChild(
    el("p", {
      class: "item-hint",
      text:
        "Faustregel: Musst du nur einen Fachbegriff erkennen, ist die Frage B1. Kommt eine Einschränkung wie " +
        "„without code“ dazu, die eine naheliegende Antwort ausschließt, ist sie B2."
    })
  );
  return c;
}

function section5() {
  const c = card("5. In drei Schritten durch die Frage");
  const list = el("ol");
  [
    {
      term: "Wer will was, und unter welcher Bedingung?",
      text:
        "Finde Rolle und Ziel und notiere Einschränkungen wie „ensure that“, „without code“ oder „at least“ getrennt davon."
    },
    {
      term: "Was für eine Frage ist es?",
      text:
        "Prüfe, ob eine Antwort verlangt ist („Which…“) oder mehrere („Which two…“, „Select all…“), und ob nach der besten " +
        "Lösung („most appropriate“) oder nach einem Fakt („what is“) gefragt wird."
    },
    {
      term: "Was fällt weg?",
      text:
        "Streiche zuerst Optionen, die technisch nicht gehen. Unter den übrigen gewinnt die, die alle Einschränkungen aus Schritt 1 erfüllt."
    }
  ].forEach(({ term, text }) => {
    const li = el("li");
    li.appendChild(el("strong", { text: term + " " }));
    li.appendChild(document.createTextNode(text));
    list.appendChild(li);
  });
  c.appendChild(list);
  c.appendChild(
    el("p", {
      class: "item-hint",
      text: "Die Signalwort-Analyse unter jeder Szenariofrage folgt denselben Schritten."
    })
  );
  return c;
}

function section6() {
  const c = card("6. Welchen Quellen du trauen kannst");

  c.appendChild(el("h3", { text: "Empfohlen" }));
  c.appendChild(
    bullets([
      {
        term: "Offizieller Exam Guide + offizieller Practice Test",
        text: "kommt direkt von Salesforce (developer.salesforce.com) und ist im Zweifel maßgeblich."
      },
      {
        term: "Trailhead",
        text: "Module, Trailmixes und Superbadges zu den Prüfungsthemen, offiziell und kostenlos."
      },
      {
        term: "Seriöse Drittanbieter",
        text:
          "z. B. Focus on Force / K2 University, Mike Wheelers Udemy-Kurse, Buch „Salesforce Certified Platform " +
          "Administrator Study Guide“ (O’Reilly, Wheeler, 2025). Zum eigenen Lernen gut, " +
          "aber urheberrechtlich geschützt: nichts daraus kopieren."
      }
    ])
  );

  c.appendChild(el("h3", { text: "Finger weg" }));
  c.appendChild(
    bullets([
      {
        term: "Exam-Dump-Seiten",
        text:
          "z. B. ExamTopics, DumpsGate, Edurely, PassItExams-Dumps u. Ä. Sie verbreiten teils geleakte Originalfragen. " +
          "Wer sie nutzt, verstößt gegen das Salesforce Certification Program Agreement und riskiert sein Zertifikat."
      }
    ])
  );

  c.appendChild(
    el("p", {
      class: "disclaimer",
      text:
        "Alle Übungsfragen in dieser App sind selbst geschrieben und orientieren sich an den öffentlichen Exam " +
        "Objectives. Originalprüfungsfragen sind keine dabei."
    })
  );
  return c;
}
