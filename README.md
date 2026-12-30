# Klimaticket-Bilanz

Mini-PWA, die zeigt, ob sich ein **KlimaTicket** rentiert – Österreich, Tirol oder ein anderes
Bundesland. Schwester-App der [Freizeitbilanz](https://github.com/Mottul/project_freizeit).

- **Erfassen:** Strecke suchen oder anlegen, Ticket wählen, hin & retour ist voreingestellt. Häufige
  Fahrten gehen mit einem Tipp, der Arbeitsweg als Serie (Wochentage, auch rückwirkend).
- **Bilanz:** Wert der Einzeltickets gegen den Ticketpreis, Prognose „bei deinem Tempo“, Verlauf,
  Kategorien und Top-Strecken.
- **Welches Ticket passt?** Rechnet dieselben Fahrten mit den anderen KlimaTickets und ganz ohne durch.
- **Mehr:** Ticket, eigener Preis (z. B. mit Arbeitgeber-Zuschuss), Gültigkeit, Strecken, Backup, Hell/Dunkel.

Alles läuft offline, die Daten bleiben ausschließlich lokal auf dem Gerät.

## So wird gerechnet

- Es zählen nur Fahrten **im Gültigkeitszeitraum**, **bis heute** und **im Geltungsbereich** des Tickets.
  Mit dem Tirol-Ticket zählt Innsbruck – Wien also nicht; die App weist solche Fahrten getrennt aus.
- Jede Fahrt speichert ihren Preis. Spätere Preisänderungen verändern alte Fahrten nicht.
- Prognose und Vergleich rechnen ab zwei Wochen Laufzeit linear auf die ganze Gültigkeit hoch. Fehlende
  Fahrten oder ein untypischer Monat verzerren das Ergebnis.
- Der Vergleich rechnet nicht abgedeckte Fahrten voll dazu. Tatsächlich deckt ein regionales Ticket den
  Abschnitt im eigenen Bundesland ab, der Rest wäre also etwas billiger.
- Bei vielen Fahrten am Tag eine Tageskarte wählen, sonst rechnet sich das Ticket zu schön.

## Preise

Recherche vom 30.12.2026, **ohne Gewähr**. Die Preise stammen aus Suchergebnissen zu Medienberichten und
Verbundseiten; die offiziellen Preislisten wurden nicht direkt geprüft.

| Ticket | Preis | Quelle |
|---|---|---|
| Ö Classic ab 1.1.2027 (Beginn bis 31.12.2026: 1.400 €) | 1.428 € | [oe24](https://www.oe24.at/a/neue-preise-so-viel-kostet-das-klimaticket-2027-900141967) |
| Ö Jugend / Senior / Spezial (bis 31.12.2026: 1.050 €) | 1.071 € | [wientoday](https://wientoday.at/klimaticket-2027-neue-preise-fruehbucher-und-spartipps-wien/) |
| Ö Classic plus Familie | 1.568 € | wientoday |
| Tirol | 625,60 € | [Land Tirol](https://www.tirol.gv.at/regierung/pressemeldungen/meldung/entlastung-fuer-oeffi-fahrgaeste-land-tirol-setzt-preisanpassung-bei-tickets-aus/) |
| Tirol Regionen | 485,30 € | [TT](https://www.tt.com/artikel/30949274/gute-nachrichten-fuer-oeffi-nutzer-klimaticket-tirol-und-vvt-karten-werden-nicht-teurer) |
| Tirol U26 / SeniorIn / Spezial | 319 € | Land Tirol |
| Tirol 75+ (andere Berichte: 159,90 €) | 159,50 € | [VVT](https://www.vvt.at/unternehmen/presse/vvt-tickets-ab-april-2026-moderate-anpassung-unterhalb-der-inflationsentwicklung) |
| Salzburg / ermäßigt | 399 € / 299 € | [VOL](https://www.vol.at/nicht-alle-regionalen-klimatickets-werden-anfang-2027-teurer/11290760), [KOSMO](https://www.kosmo.at/klimaticket-2027-wo-die-preise-steigen-und-wo-sie-gleich-bleiben/) |
| OÖ Gesamt / Regional + Linz / ermäßigt | 717 € / 646 € / 598 € | VOL, [OÖVV](https://www.ooevv.at/de/tickets-preise/klimaticket.html) |
| Vorarlberg (mit Sofortrabatt 396 €) | 448 € | [VOL](https://www.vol.at/klimatickets-2027-vorarlberg-geht-einen-anderen-weg/11291969) |
| Kärnten / Steiermark (seit Juli 2026) | 449 € / 532 € | KOSMO |
| VOR MetropolRegion / ermäßigt / Region | 1.053,10 € / 738,40 € / 570 € | [exxpress](https://exxpress.at/economy/klimaticket-wird-teurer-hier-steigen-die-preise-2027-besonders-stark/) |

Bei den **Strecken** sind die VVT-Preise (1, 2, 3 und 8 Zonen, Stadtverkehre) und Wien belegt. Innsbruck –
Wien und Wien – Graz sind Richtwerte aus einem Medienbericht. Wo nichts Verlässliches zu finden war, fragt die
App nach dem Preis.

**Preise aktualisieren:** `data.js` ändern. Neue Tarife bekommen eine neue `id`, abgelaufene `alt: true`. Bei
geänderten `STRECKEN` die `VORLAGE_VERSION` erhöhen. In `sw.js` immer die `CACHE`-Version erhöhen.

## Veröffentlichen (GitHub Pages)

1. **Settings → Pages** → *Deploy from a branch*, Branch wählen, Ordner `/ (root)`.
2. Nach etwa einer Minute läuft die App unter `https://<name>.github.io/Klimaticket-Bilanz/`.
3. Am Handy installieren: **Android** in Chrome über ⋮ → *App installieren*, **iPhone** in Safari über
   Teilen → *Zum Home-Bildschirm*.

## Entwicklung

Kein Build, keine Abhängigkeiten.

```bash
npm run serve            # http://localhost:8080
npm test                 # Logik-Tests (node --test)
npm run e2e -- <ordner>  # Browser-Rauchtest mit Playwright, Screenshots optional
```

Privates Projekt, kein Angebot von KlimaTicket, ÖBB oder VVT.
