# CLAUDE.md

Klimaticket-Bilanz: Mini-PWA, die prüft, ob sich ein KlimaTicket rentiert. Vanilla HTML/CSS/JS ohne Build,
offline, Daten nur im `localStorage`. UI-Sprache und Kommentare sind Deutsch. Vorbild: `Mottul/project_freizeit`.

## Aufbau

- `data.js` – `TARIFE` (Preis, `gilt` = Gebiete, `art` = Personengruppe), `GEBIETE`, `KATEGORIEN`, `STRECKEN`.
- `bilanz.js` – **reine Logik** ohne DOM, getestet in `tests/bilanz.test.js`. Neue Rechen- oder Prüflogik
  gehört hierher, nicht in `app.js`.
- `app.js` – Oberfläche und Zustand (`stand` → `localStorage['klimaticketbilanz-v1']`).
- `sw.js` – Offline-Cache. **Bei jeder Änderung an App-Dateien `CACHE` hochzählen**, neue Dateien in `ASSETS`.

## Leitplanken

- Keine Netzanfragen, keine externen Skripte oder Schriften.
- Fahrten speichern Preis und Gebiet als Momentaufnahme.
- Gespeicherte und importierte Daten nur über `KT.pruefeStand`; neue Felder dort ergänzen, sonst fallen sie
  beim nächsten Laden weg. Alles in `innerHTML` durch `esc()`.
- Datum als `JJJJ-MM-TT` in Ortszeit (`KT.heute()`), gerechnet wird in UTC (`plusTage`, `tageInkl`).
- `STRECKEN`-IDs und Tarif-IDs nie ändern, gespeicherte Daten verweisen darauf.
- Preise nur mit Quelle (README); ohne Beleg 0 lassen, die App fragt dann nach.
- Alle Apps unter `*.github.io` teilen Speicher und Cache: eigene Schlüssel, nur eigene Caches löschen.

## Vor dem Commit

`npm test` und `npm run e2e -- <ordner>`, Screenshots ansehen (hell, dunkel, schmal).
