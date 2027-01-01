// tourSteps.js — Texte und Ablauf des Tutorials. Ohne DOM-Zugriff, damit die Logik testbar bleibt.
//
// Ablauf: Beim allerersten Start läuft der Rundgang über Startseite und „Heute“ mit durchgehender
// Zählung (1/9 bis 9/9). Jede weitere Ansicht erklärt ihre eigenen Schaltflächen beim ersten Öffnen.

import { offeredPaths } from "./learningScope.js";

const severalPaths = offeredPaths.length > 1;
const TOUR_KEY = "salesforce-trainer-tutorial";

const START = "#/onboarding";
const TODAY = "#/dashboard";

export const tourSteps = {
  [START]: [
    {
      target: ".start-logo",
      title: "Willkommen im Trainer",
      text: "Dieses Tutorial zeigt dir die wichtigsten Schaltflächen. „Weiter“ führt zum nächsten Schritt, mit „Tutorial beenden“ steigst du aus."
    },
    {
      target: ".onboarding-card-recommended .onboarding-choose-btn",
      title: severalPaths ? "Lernpfad wählen" : "Lernpfad starten",
      text: !severalPaths ? "Hier startest du mit Foundations, der Prüfung am Ende der Weiterbildung." : "Hier startest du mit Foundations, der Prüfung am Ende der Weiterbildung. Weiter unten stehen die Administrator-Pfade für später. Wechseln kannst du jederzeit.",
      next: "Pfad wählen"
    }
  ],
  [TODAY]: [
    {
      target: '#nav a[href="#/dashboard"]',
      title: "Heute",
      text: "Deine Startseite. Nach deiner ersten Einheit siehst du hier auch fällige Wiederholungen, deine Abdeckung und deine Schwachpunkte."
    },
    {
      target: ".hero-btn",
      title: "Einheit starten",
      text: "Der schnellste Einstieg: Dieser Knopf öffnet deine Tageseinheit mit neuen Vokabeln, Definitionen, Lesefragen und fälligen Wiederholungen. Hast du sie pausiert, machst du hier an derselben Stelle weiter."
    },
    {
      target: '#nav a[href="#/quiz"]',
      title: "Üben & Testen",
      text: "Hier übst du einzelne Themen, trainierst dein Tempo oder machst eine Vollprüfung mit echter Fragenzahl und Zeit."
    },
    {
      target: '#nav a[href="#/glossary"]',
      title: "Glossar",
      text: "Alle Fachbegriffe zum Nachschlagen, mit deutscher Erklärung, Beispiel und Verwechslungsgefahr."
    },
    {
      target: '#nav a[href="#/practice"]',
      title: "Praxis",
      text: "Freiwillige Aufgaben zum Ausprobieren in einer kostenlosen Salesforce-Übungsumgebung."
    },
    {
      target: '#nav a[href="#/progress"]',
      title: "Fortschritt",
      text: "Zeigt deine Trefferquote, dein Wochenziel und die Themen, bei denen du noch unsicher bist."
    },
    {
      target: '#settings-link, #nav a[href="#/settings"]',
      title: "Einstellungen",
      text: "Hier änderst du Design, Lernpfad und Tagesziel und sicherst deinen Lernstand. Dieses Tutorial startest du jederzeit auf „Heute“ neu. Öffnest du einen Bereich zum ersten Mal, erkläre ich dir dort die Schaltflächen."
    }
  ],
  "#/learn": [
    {
      target: ".session-status-bar",
      title: "Wo du gerade stehst",
      text: "Links siehst du Runde, Aufgabe und Lernzeit. „Prüfungsenglisch“ öffnet den Leitfaden für typische Formulierungen in der Prüfung."
    },
    {
      target: ".vocab-intro-card .quiz-actions",
      title: "Neue Vokabel",
      text: "„Verstanden, weiter“ bringt dich zur nächsten Karte. „Kenne ich, direkt abfragen“ stellt dir sofort eine Aufgabe dazu."
    },
    {
      target: ".item-card .meta-pills, .fallakte-head",
      title: "Antworten und einschätzen",
      text: "Bei Aufgaben wählst du eine Antwort und klickst auf „Prüfen“. Danach gibst du von 1 bis 5 an, wie sicher du warst. Daraus ergibt sich, wann die Aufgabe wiederkommt."
    },
    {
      target: ".session-toolbar-bottom",
      title: "Vormerken, pausieren, beenden",
      text: "„Vormerken“ legt dir die Aufgabe bald wieder vor. „Pausieren“ merkt sich deine Stelle. „Einheit beenden“ schließt die Runde ab, deine Antworten bleiben gespeichert."
    }
  ],
  "#/quiz": [
    {
      target: '[aria-labelledby="mode-practice-title"] .primary-btn',
      title: "Gezielt üben",
      text: "Startet Übungen ohne Zeitdruck. Nach jeder Antwort bekommst du sofort die Erklärung."
    },
    {
      target: ".quiz-filters > summary",
      title: "Filter anpassen",
      text: "Grenzt „Gezielt üben“ ein, zum Beispiel auf ein Thema oder auf Aufgaben, die du zuletzt falsch beantwortet oder mit „Vormerken“ markiert hast. Für die Prüfungen gelten die Filter nicht."
    },
    {
      target: '[aria-labelledby="mode-exam-title"] .secondary-btn',
      title: "Tempotraining",
      text: "Zehn englische Fragen in zehn Minuten, also schneller als in der echten Prüfung. Die Auflösung siehst du erst am Ende."
    },
    {
      target: '[aria-labelledby="mode-full-title"] .secondary-btn',
      title: "Vollprüfung",
      text: "Eine ganze Prüfung mit Fragenzahl, Zeit und Themenverteilung wie beim echten Termin."
    },
    {
      target: ".view-header-row .compact-link-btn",
      title: "Leitfaden: Prüfungsenglisch",
      text: "Erklärt Formulierungen, die in englischen Prüfungsfragen immer wieder vorkommen."
    }
  ],
  "#/glossary": [
    {
      target: ".glossary-filter-card .filter-field",
      title: "Suche",
      text: "Tippe einen Begriff ein. Die Liste passt sich beim Schreiben an."
    },
    {
      target: ".glossary-filters-details > summary",
      title: "Weitere Filter",
      text: "Hier grenzt du die Liste nach Prüfungsthema, Englisch-Niveau oder Lernstatus ein."
    },
    {
      target: ".glossary-count-row .compact-link-btn",
      title: "Angezeigte vormerken",
      text: "Merkt alle gerade angezeigten Begriffe auf einmal für deine Lerneinheit vor."
    },
    {
      target: ".glossary-card summary",
      title: "Mehr zum Begriff",
      text: "Klappt Salesforce-Kontext, Beispielsatz und Verwechslungsgefahr auf."
    },
    {
      target: ".glossary-review-btn",
      title: "Vormerken",
      text: "Nimmt nur diesen einen Begriff in deine Lerneinheit auf."
    }
  ],
  "#/practice": [
    {
      target: ".practice-task h3",
      title: "Praxisaufgabe",
      text: "Unter jeder Überschrift steht, was zu tun ist. Gelöst wird die Aufgabe in deiner Salesforce-Übungsumgebung."
    },
    {
      target: ".practice-task-check",
      title: "Erledigt",
      text: "Hake die Aufgabe ab, wenn du fertig bist. Der Zähler oben zählt mit."
    }
  ],
  "#/progress": [
    {
      target: "#progress-tab-overview",
      title: "Übersicht",
      text: "Trefferquote, Wiederholungen, Wochenziel und Wochenrückblick."
    },
    {
      target: "#progress-tab-domains",
      title: "Prüfungsthemen",
      text: "Zeigt für jedes Prüfungsthema, wie weit du bist und wo es noch hakt."
    },
    {
      target: "#progress-tab-formats",
      title: "Formate & Meilenstein",
      text: "Vergleicht deine Ergebnisse je Übungsformat und zeigt dein Monatsziel."
    }
  ],
  "#/settings": [
    {
      target: '[data-tour="theme"]',
      title: "Helles oder dunkles Design",
      text: "Wechselt die Farben der App sofort."
    },
    ...(severalPaths ? [{
      target: '[data-tour="path"]',
      title: "Lernpfad wechseln",
      text: "Wähle hier Foundations oder einen Administrator-Pfad. Dein Fortschritt bleibt erhalten."
    }] : []),
    {
      target: ".settings-goal-card",
      title: "Lernziel",
      text: "Lege fest, wie viele Minuten du pro Tag lernen willst und wann dein Lernplan beginnt. Mit einem Prüfungstermin passt er sich an die verbleibende Zeit an."
    },
    {
      target: '[data-tour="restart"]',
      title: "Tutorial erneut starten",
      text: "Mit diesem Knopf siehst du alle Sprechblasen noch einmal."
    },
    {
      target: '[data-tour="export"]',
      title: "Lernstand exportieren",
      text: "Speichert deinen Lernstand als Datei. Das lohnt sich ab und zu, denn er liegt nur in diesem Browser."
    },
    {
      target: '[data-tour="import"]',
      title: "Lernstand importieren",
      text: "Spielt eine gesicherte Datei wieder ein, etwa auf einem anderen Gerät."
    },
    {
      target: ".danger-zone .danger-btn",
      title: "Lernfortschritt löschen",
      text: "Setzt deine Ergebnisse endgültig zurück. Vorher fragt der Trainer noch einmal nach."
    }
  ]
};

const inactive = () => ({ active: false, intro: false, seen: [] });

export function readTour() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOUR_KEY));
    if (!saved || typeof saved !== "object") return null;
    return {
      active: saved.active === true,
      intro: saved.intro === true,
      seen: Array.isArray(saved.seen) ? saved.seen.filter((route) => route in tourSteps) : []
    };
  } catch {
    return null;
  }
}

function writeTour(tour) {
  try {
    localStorage.setItem(TOUR_KEY, JSON.stringify(tour));
  } catch {
    // Ohne Speicher läuft der Trainer weiter; das Tutorial erscheint dann beim nächsten Start erneut.
  }
}

/** Neue Lernende bekommen das Tutorial automatisch. Wer schon einen Lernpfad hat, startet es auf „Heute“ oder in den Einstellungen. */
export function initTour(hasPath) {
  if (!readTour()) writeTour(hasPath ? inactive() : { active: true, intro: false, seen: [] });
}

export function restartTour() {
  writeTour({ active: true, intro: false, seen: [START] });
}

export function endTour() {
  writeTour(inactive());
}

export function markSeen(route) {
  const tour = readTour() ?? inactive();
  writeTour({
    active: tour.active,
    intro: tour.intro || route === START,
    seen: [...new Set([...tour.seen, route])]
  });
}

/** Schritte einer Ansicht samt Zählung oder null, wenn dort nichts (mehr) zu erklären ist. */
export function planTour(tour, route, isPresent = () => true) {
  if (!tour?.active || tour.seen.includes(route) || !tourSteps[route]) return null;
  const steps = tourSteps[route].filter((step) => isPresent(step.target));
  if (steps.length === 0) return null;
  if (route === START) return { steps, offset: 0, total: steps.length + tourSteps[TODAY].length };
  const offset = route === TODAY && tour.intro ? tourSteps[START].length : 0;
  return { steps, offset, total: offset + steps.length };
}
