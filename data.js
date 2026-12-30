/* Vorlagen: KlimaTicket-Preise, Geltungsbereiche, Kategorien und Strecken.
 * Preisstand: Recherche vom 30.12.2026 ohne Gewähr (Quellen im README). Alles ist in der App editierbar. */
(function (root) {
  'use strict';

  // Erhöhen, wenn sich STRECKEN ändert: bestehende Nutzer bekommen die neue Vorlage beim Start.
  const VORLAGE_VERSION = 1;

  // Wo eine Fahrt stattfindet bzw. wo ein Ticket gilt. 'oe' = über Verbundgrenzen hinweg.
  const GEBIETE = [
    { id: 'tirol', name: 'Tirol' },
    { id: 'vorarlberg', name: 'Vorarlberg' },
    { id: 'salzburg', name: 'Salzburg' },
    { id: 'ooe', name: 'Oberösterreich' },
    { id: 'kaernten', name: 'Kärnten' },
    { id: 'steiermark', name: 'Steiermark' },
    { id: 'wien', name: 'Wien' },
    { id: 'noebgld', name: 'Niederösterreich / Burgenland (ohne Wien)' },
    { id: 'ost', name: 'Zwischen Wien und NÖ / Burgenland' },
    { id: 'oe', name: 'Über Bundesländer hinweg / ganz Österreich' },
  ];

  /* gilt:     Gebiete, in denen das Ticket Fahrten abdeckt ('alle' = ganz Österreich)
   * art:      voll | erm (Jugend/U26, Senior, Spezial) | s75 | familie – nur Passendes wird verglichen
   * alt:      nicht mehr neu erhältlich, erscheint nicht im Vergleich
   * teil:     gilt nur in einem Teil des Gebiets */
  const TARIFE = [
    { id: 'oe-classic-27', gruppe: 'Österreich', name: 'KlimaTicket Ö Classic (ab 1.1.2027)', kurz: 'Ö Classic', preis: 1428, gilt: ['alle'], art: 'voll' },
    { id: 'oe-erm-27', gruppe: 'Österreich', name: 'KlimaTicket Ö Jugend / Senior / Spezial (ab 1.1.2027)', kurz: 'Ö ermäßigt', preis: 1071, gilt: ['alle'], art: 'erm' },
    { id: 'oe-familie-27', gruppe: 'Österreich', name: 'KlimaTicket Ö Classic plus Familie (ab 1.1.2027)', kurz: 'Ö Classic Familie', preis: 1568, gilt: ['alle'], art: 'familie' },
    { id: 'oe-classic-26', gruppe: 'Österreich', name: 'KlimaTicket Ö Classic (Beginn bis 31.12.2026)', kurz: 'Ö Classic 2026', preis: 1400, gilt: ['alle'], art: 'voll', alt: true },
    { id: 'oe-erm-26', gruppe: 'Österreich', name: 'KlimaTicket Ö Jugend / Senior / Spezial (Beginn bis 31.12.2026)', kurz: 'Ö ermäßigt 2026', preis: 1050, gilt: ['alle'], art: 'erm', alt: true },

    { id: 'tirol', gruppe: 'Tirol', name: 'KlimaTicket Tirol', kurz: 'Tirol', preis: 625.6, gilt: ['tirol'], art: 'voll' },
    { id: 'tirol-regionen', gruppe: 'Tirol', name: 'KlimaTicket Tirol Regionen (zwei Gebiete)', kurz: 'Tirol Regionen', preis: 485.3, gilt: ['tirol'], art: 'voll', teil: true },
    { id: 'tirol-erm', gruppe: 'Tirol', name: 'KlimaTicket Tirol U26 / SeniorIn / Spezial', kurz: 'Tirol ermäßigt', preis: 319, gilt: ['tirol'], art: 'erm' },
    { id: 'tirol-75', gruppe: 'Tirol', name: 'KlimaTicket Tirol SeniorIn 75+', kurz: 'Tirol 75+', preis: 159.5, gilt: ['tirol'], art: 's75' },

    { id: 'salzburg', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket Salzburg', kurz: 'Salzburg', preis: 399, gilt: ['salzburg'], art: 'voll' },
    { id: 'salzburg-erm', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket Salzburg U26 / Senior / Spezial', kurz: 'Salzburg ermäßigt', preis: 299, gilt: ['salzburg'], art: 'erm' },
    { id: 'vorarlberg', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket Vorarlberg (396 € mit Sofortrabatt)', kurz: 'Vorarlberg', preis: 448, gilt: ['vorarlberg'], art: 'voll' },
    { id: 'ooe', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket OÖ Gesamt (2027)', kurz: 'OÖ Gesamt', preis: 717, gilt: ['ooe'], art: 'voll' },
    { id: 'ooe-regional', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket OÖ Regional + Linz (2027)', kurz: 'OÖ Regional + Linz', preis: 646, gilt: ['ooe'], art: 'voll', teil: true },
    { id: 'ooe-erm', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket OÖ Gesamt ermäßigt (2027)', kurz: 'OÖ ermäßigt', preis: 598, gilt: ['ooe'], art: 'erm' },
    { id: 'kaernten', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket Kärnten (seit Juli 2026)', kurz: 'Kärnten', preis: 449, gilt: ['kaernten'], art: 'voll' },
    { id: 'steiermark', gruppe: 'Weitere Bundesländer', name: 'KlimaTicket Steiermark (seit Juli 2026)', kurz: 'Steiermark', preis: 532, gilt: ['steiermark'], art: 'voll' },
    { id: 'vor-metropol', gruppe: 'Weitere Bundesländer', name: 'VOR KlimaTicket MetropolRegion (2027)', kurz: 'VOR MetropolRegion', preis: 1053.1, gilt: ['wien', 'noebgld', 'ost'], art: 'voll' },
    { id: 'vor-metropol-erm', gruppe: 'Weitere Bundesländer', name: 'VOR KlimaTicket MetropolRegion ermäßigt (2027)', kurz: 'VOR Metropol ermäßigt', preis: 738.4, gilt: ['wien', 'noebgld', 'ost'], art: 'erm' },
    { id: 'vor-region', gruppe: 'Weitere Bundesländer', name: 'VOR KlimaTicket Region, ohne Wien (2027)', kurz: 'VOR Region', preis: 570, gilt: ['noebgld'], art: 'voll' },
  ];

  const KATEGORIEN = [
    { id: 'stadt', name: 'Stadtverkehr', icon: '🚋' },
    { id: 'regional', name: 'Regionalverkehr', icon: '🚌' },
    { id: 'fern', name: 'Fernverkehr', icon: '🚄' },
    { id: 'sonstiges', name: 'Sonstiges', icon: '🎫' },
  ];

  const stadtTirol = () => [
    { id: 'einzel', name: 'Einzelticket', preis: 1.6 },
    { id: 'einzel-erm', name: 'Einzelticket ermäßigt', preis: 1.1 },
  ];

  // Preis 0 = nicht belegt gefunden; die App warnt dann und fragt nach dem Preis.
  const STRECKEN = [
    {
      id: 'innsbruck-stadt', name: 'Innsbruck Stadtverkehr', kat: 'stadt', gebiet: 'tirol',
      tickets: [
        { id: 'einzel', name: 'Einzelticket', preis: 3.3 },
        { id: 'einzel-erm', name: 'Einzelticket ermäßigt', preis: 2.2 },
        { id: 'tag', name: '24-Stunden-Ticket', preis: 7.3 },
        { id: 'tag-erm', name: '24-Stunden-Ticket ermäßigt', preis: 5.1 },
      ],
      hinweis: 'Ab drei Fahrten am Tag wäre das 24-Stunden-Ticket günstiger.',
    },
    { id: 'kufstein-stadt', name: 'Kufstein Stadtverkehr', kat: 'stadt', gebiet: 'tirol', tickets: stadtTirol(), hinweis: '' },
    { id: 'schwaz-stadt', name: 'Schwaz Stadtverkehr', kat: 'stadt', gebiet: 'tirol', tickets: stadtTirol(), hinweis: '' },
    { id: 'lienz-stadt', name: 'Lienz Stadtverkehr', kat: 'stadt', gebiet: 'tirol', tickets: stadtTirol(), hinweis: '' },
    {
      id: 'vvt-regional', name: 'VVT Regionalfahrt', kat: 'regional', gebiet: 'tirol',
      tickets: [
        { id: 'z1', name: '1 Zone', preis: 1.6 },
        { id: 'z2', name: '2 Zonen', preis: 3.1 },
        { id: 'z3', name: '3 Zonen', preis: 4.7 },
        { id: 'z8', name: '8 Zonen', preis: 12.6 },
      ],
      hinweis: 'Regulärer Einzelpreis, Innsbruck zählt als 2 Zonen. Für deine Stammstrecke am besten eine eigene Strecke anlegen.',
    },
    {
      id: 'innsbruck-wien', name: 'Innsbruck – Wien', kat: 'fern', gebiet: 'oe',
      tickets: [{ id: 'standard', name: 'Standardticket 2. Klasse', preis: 87 }],
      hinweis: 'Richtwert aus einem Medienbericht, Stand unklar. Mit Vorteilscard etwa die Hälfte.',
    },
    { id: 'innsbruck-salzburg', name: 'Innsbruck – Salzburg', kat: 'fern', gebiet: 'oe', tickets: [{ id: 'standard', name: 'Standardticket 2. Klasse', preis: 0 }], hinweis: '' },
    {
      id: 'wien-graz', name: 'Wien – Graz', kat: 'fern', gebiet: 'oe',
      tickets: [{ id: 'standard', name: 'Standardticket 2. Klasse', preis: 43.1 }],
      hinweis: 'Richtwert aus einem Medienbericht, Stand unklar. Mit Vorteilscard etwa die Hälfte.',
    },
    { id: 'wien-salzburg', name: 'Wien – Salzburg', kat: 'fern', gebiet: 'oe', tickets: [{ id: 'standard', name: 'Standardticket 2. Klasse', preis: 0 }], hinweis: '' },
    { id: 'wien-stadt', name: 'Wien Stadtverkehr', kat: 'stadt', gebiet: 'wien', tickets: [{ id: 'einzel', name: 'Einzelfahrt digital', preis: 3.1 }], hinweis: 'Preis ab 1.1.2027.' },
    {
      id: 'salzburg-stadt', name: 'Salzburg Stadtverkehr', kat: 'stadt', gebiet: 'salzburg',
      tickets: [
        { id: 'einzel', name: 'Einzelticket Kernzone', preis: 2.5 },
        { id: 'tag', name: '24-Stunden-Ticket Kernzone', preis: 5.2 },
      ],
      hinweis: 'Erhöhung auf 2,60 € bzw. 5,40 € angekündigt.',
    },
  ];

  const daten = { TARIFE, GEBIETE, KATEGORIEN, STRECKEN, VORLAGE_VERSION };
  root.KT_DATEN = daten;
  if (typeof module !== 'undefined' && module.exports) module.exports = daten;
})(typeof globalThis !== 'undefined' ? globalThis : this);
