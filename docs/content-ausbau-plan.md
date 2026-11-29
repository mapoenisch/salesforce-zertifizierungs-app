# Content-Ausbau-Plan: ~150 neue Items

Ziel: Solide Prüfungsabdeckung + 10 % Puffer über dem Mindestbedarf. Neue Gesamtmenge ~434 prüfungsähnliche Items (heute 285). Verteilung proportional zu den offiziellen Exam-Gewichten (Stand: Admin-Guide, Foundations 32/28/25/15).

## Verteilung pro Domain

### Administrator (neu 84 Items → 264 gesamt)

| Domain | Gewicht | Ist | Ziel | Neu |
|---|---:|---:|---:|---:|
| Data and Analytics Management | 17 % | 31 | 45 | **+14** |
| Configuration and Setup | 15 % | 26 | 40 | **+14** |
| Object Manager and Lightning App Builder | 15 % | 25 | 40 | **+15** |
| Automation | 15 % | 27 | 40 | **+13** |
| Sales and Marketing Applications | 10 % | 19 | 26 | **+7** |
| Service and Support Applications | 10 % | 17 | 26 | **+9** |
| Productivity and Collaboration | 10 % | 19 | 26 | **+7** |
| Agentforce | 8 % | 16 | 21 | **+5** |

### Foundations (neu 65 Items → 170 gesamt)

| Domain | Gewicht | Ist | Ziel | Neu |
|---|---:|---:|---:|---:|
| Salesforce Ecosystem | 32 % | 33 | 54 | **+21** |
| Navigation | 28 % | 31 | 48 | **+17** |
| Data Model | 25 % | 26 | 42 | **+16** |
| Reports & Dashboards | 15 % | 15 | 26 | **+11** |

## Formatsmix der ~150 neuen Items

| Format | Anzahl | Begründung |
|---|---:|---|
| Szenario-Einzelfrage (Single-Choice) | ~75 | Grundformat, domänenproportional verteilen |
| Szenario-Einzelfrage (Multiple-Select) | ~42 | hebt MS-Anteil von 8 % auf ~15 % |
| Reading-Passage mit 2–3 Teilfragen | ~10 Passagen / ~32 Teilfragen | hebt `hard`-Anteil und deckt mehrteilige Passagen ab |

Schwierigkeitsziel über alle neuen Items: **~45–50 % `hard`**, Rest `medium` (keine neuen `easy` nötig — `easy` ist mit 84+40 bereits gut abgedeckt). Multiple-Select und `hard` dürfen sich überschneiden.

## Akzeptanzkriterien (aus dem Bericht, jetzt prüfbar)

- `hard`-Anteil ≥ 15 % über alle 434 Items
- Multiple-Select-Anteil ≥ 15 %
- ≥ 10 Passagen mit mehr als einer Teilfrage
- Content-Test auf Optionspositions-Verteilung bleibt grün (Shuffle-Regel beim Authoring einhalten: richtige Antwort nicht immer an derselben Position)

## Hinweise fürs Authoring

- Jede Frage: `disclaimer`-Feld, `questionTextDe`, `signalWordAnalysis`, `germanExplanation`, `source` — wie im bestehenden Schema.
- Passagen-Teilfragen: `difficulty` wird von der Passage vererbt, kann aber überschrieben werden.
- Keine Exam-Dumps; synthetische Szenarien mit eigenen Formulierungen (vgl. `source`-Referenzen in bestehenden Daten).
