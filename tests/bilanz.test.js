const test = require('node:test');
const assert = require('node:assert/strict');
const KT = require('../bilanz.js');
const D = require('../data.js');

const einst = (e = {}) => ({ tarif: 'tirol', preis: 625.6, gebiet: 'tirol', zeitraum: { von: '2027-01-01', bis: '2027-12-31' }, theme: 'auto', ...e });
let n = 0;
const fahrt = (f = {}) => ({ id: 'f' + n++, datum: '2027-01-10', streckeId: 's', streckeName: 'S', kat: 'regional', gebiet: 'tirol', ticket: 'Einzel', anzahl: 2, preis: 10, ...f });
const bilanz = (fahrten, e, heute = '2027-01-31') => KT.berechneBilanz(fahrten, einst(e), D.KATEGORIEN, D.TARIFE, heute);

test('Vorlage besteht die eigene Prüfung unverändert', () => {
  const s = KT.pruefeStand({ vorlage: D.VORLAGE_VERSION, strecken: D.STRECKEN }, einst(), D);
  assert.deepEqual(s.strecken, D.STRECKEN);
  assert.equal(new Set(D.TARIFE.map((t) => t.id)).size, D.TARIFE.length);
  const gebiete = new Set([...D.GEBIETE.map((g) => g.id), 'alle']);
  for (const t of D.TARIFE) assert.ok(t.preis > 100 && t.gilt.every((g) => gebiete.has(g)), t.id);
});

test('Bilanz: Wert, Rest, Schnitt, Gewinnzone', () => {
  const b = bilanz([fahrt(), fahrt({ datum: '2027-01-12', anzahl: 1, preis: 5.5 })]);
  assert.equal(b.wert, 25.5);
  assert.equal(b.einzelfahrten, 3);
  assert.equal(b.schnitt, 8.5);
  assert.equal(b.rest, 600.1);
  assert.equal(b.saldo, -600.1);
  assert.equal(b.nochFahrten, 71);
  const g = bilanz([fahrt({ preis: 10 }), fahrt({ datum: '2027-01-20', preis: 5 })], { preis: 30 });
  assert.equal(g.saldo, 0);
  assert.equal(g.gewinnAb, '2027-01-20');
});

test('Bilanz: leer und Preis 0 ohne Division durch 0', () => {
  for (const b of [bilanz([]), bilanz([], { preis: 0 }), bilanz([fahrt({ preis: 0 })])]) {
    for (const v of [b.quote, b.schnitt, b.nochFahrten, b.kostenProFahrt]) assert.ok(Number.isFinite(v));
  }
});

test('Nur Fahrten im Geltungsbereich zählen, fremde werden ausgewiesen', () => {
  const f = [fahrt(), fahrt({ gebiet: 'oe', anzahl: 2, preis: 87 })];
  const t = bilanz(f);
  assert.equal(t.wert, 20);
  assert.deepEqual(t.nichtGedeckt, { anzahl: 2, wert: 174 });
  const oe = bilanz(f, { tarif: 'oe-classic-27', preis: 1428 });
  assert.equal(oe.wert, 194);
  assert.equal(oe.nichtGedeckt.anzahl, 0);
});

test('Eigenes Ticket nutzt das eingestellte Gebiet', () => {
  assert.deepEqual(KT.geltung(einst({ tarif: 'eigen', gebiet: 'salzburg' }), D.TARIFE), ['salzburg']);
  assert.ok(KT.deckt(KT.geltung(einst({ tarif: 'eigen', gebiet: 'oe' }), D.TARIFE), 'tirol'));
  assert.ok(KT.deckt(KT.geltung(einst({ tarif: 'eigen', gebiet: 'ost' }), D.TARIFE), 'wien'));
});

test('Zeitraum und geplante Fahrten', () => {
  const b = bilanz([fahrt({ datum: '2026-12-31' }), fahrt({ datum: '2027-01-01' }), fahrt({ datum: '2027-01-31' }), fahrt({ datum: '2027-02-01' }), fahrt({ datum: '2028-01-01' })]);
  assert.equal(b.wert, 40);
  assert.equal(b.geplant, 1);
});

test('Prognose: rentiert / rentiert nicht / zu früh', () => {
  // 100 € in 31 Tagen → 1177,42 € im Jahr
  const gut = bilanz([fahrt({ anzahl: 1, preis: 100 })]).prognose;
  assert.equal(gut.endwert, 1177.42);
  assert.equal(gut.rentiertAb, KT.plusTage('2027-01-31', Math.ceil(525.6 * 0.31)));
  const schlecht = bilanz([fahrt()]).prognose;
  assert.equal(schlecht.lohntSich, false);
  assert.equal(schlecht.rentiertAb, null);
  assert.equal(bilanz([fahrt({ datum: '2027-01-02' })], {}, '2027-01-05').prognose, null);
  assert.equal(bilanz([fahrt()], {}, '2028-02-01').prognose, null);
  assert.equal(bilanz([fahrt()], { zeitraum: { von: '2027-01-01', bis: '' } }).prognose, null);
});

test('Ticketvergleich: Preis plus nicht abgedeckte Fahrten', () => {
  const f = [fahrt({ anzahl: 100, preis: 10 }), fahrt({ gebiet: 'oe', anzahl: 2, preis: 87 })];
  const v = KT.vergleicheTickets(f, einst(), D.TARIFE, '2027-12-31');
  assert.equal(v.hochgerechnet, false);
  const z = Object.fromEntries(v.zeilen.map((x) => [x.id, x.gesamt]));
  assert.equal(z.ohne, 1174);
  assert.equal(z.tirol, 799.6);
  assert.equal(z['oe-classic-27'], 1428);
  assert.equal(z.salzburg, undefined, 'deckt keine Fahrt ab');
  assert.equal(z['tirol-erm'], undefined, 'andere Personengruppe');
  assert.equal(z['oe-classic-26'], undefined, 'nicht mehr erhältlich');
  assert.deepEqual(v.zeilen.map((x) => x.gesamt), [...v.zeilen.map((x) => x.gesamt)].sort((a, b) => a - b));
});

test('Ticketvergleich: Hochrechnung, eigener Preis, ermäßigte Gruppe, leer', () => {
  const v = KT.vergleicheTickets([fahrt({ anzahl: 1, preis: 100 })], einst({ tarif: 'tirol-erm', preis: 200 }), D.TARIFE, '2027-01-31');
  assert.equal(v.hochgerechnet, true);
  assert.equal(v.zeilen.find((z) => z.id === 'ohne').gesamt, 1177.42);
  assert.equal(v.zeilen.find((z) => z.meins).gesamt, 200);
  assert.deepEqual(v.zeilen.map((z) => z.id).sort(), ['oe-erm-27', 'ohne', 'tirol-erm']);
  assert.equal(KT.vergleicheTickets([], einst(), D.TARIFE, '2027-01-31'), null);
});

test('Datum: Jahresende, Schaltjahr, Sommerzeit, ungültig', () => {
  assert.equal(KT.jahresEnde('2027-01-01'), '2027-12-31');
  assert.equal(KT.jahresEnde('2027-04-15'), '2028-04-14');
  assert.equal(KT.jahresEnde('2028-02-29'), '2029-02-28');
  assert.equal(KT.plusTage('2027-03-27', 2), '2027-03-29');
  assert.equal(KT.tageInkl('2027-01-01', '2027-12-31'), 365);
  assert.equal(KT.istDatum('2027-02-30'), false);
  assert.equal(KT.istDatum('2027-13-01'), false);
  assert.equal(KT.heute(new Date(2027, 0, 5, 0, 5)), '2027-01-05');
});

test('Serie: nur gewählte Wochentage, Grenzen inklusive', () => {
  // 4.1.2027 ist ein Montag
  assert.deepEqual(KT.serienDaten('2027-01-04', '2027-01-11', [1, 3]), ['2027-01-04', '2027-01-06', '2027-01-11']);
  assert.deepEqual(KT.serienDaten('2027-01-04', '2027-01-03', [1]), []);
  assert.equal(KT.serienDaten('2027-01-01', '2030-01-01', [0, 1, 2, 3, 4, 5, 6]).length, 366);
});

test('Suche: Reihenfolge egal, Umlaute, Gebiet', () => {
  const s = (q) => KT.sucheStrecken(D.STRECKEN, D.KATEGORIEN, D.GEBIETE, q).map((x) => x.id);
  assert.equal(s('wien innsbruck')[0], 'innsbruck-wien');
  assert.equal(s('innsbruck')[0], 'innsbruck-salzburg');
  assert.ok(s('tirol').includes('vvt-regional'));
  assert.deepEqual(s('  '), []);
  assert.deepEqual(s('xyz'), []);
});

test('Tageskarte erkennen', () => {
  assert.ok(KT.istTageskarte('24-Stunden-Ticket'));
  assert.ok(KT.istTageskarte('Tageskarte'));
  assert.ok(!KT.istTageskarte('Einzelticket'));
});

test('Häufige Fahrten: nach Nutzung, mit letztem Preis', () => {
  const h = KT.haeufigeFahrten([fahrt({ preis: 1 }), fahrt({ datum: '2027-01-11', preis: 2 }), fahrt({ streckeId: 'x' })]);
  assert.equal(h.length, 2);
  assert.equal(h[0].preis, 2);
});

test('Prüfung: Kaputtes fällt weg, Gutes bleibt', () => {
  const gut = fahrt({ serie: 'abc' });
  const s = KT.pruefeStand(
    {
      einstellungen: { tarif: 'constructor', preis: '99,5', gebiet: '__proto__', zeitraum: { von: '2027-02-30', bis: '2027-05-01' }, theme: 'x' },
      fahrten: [gut, gut, null, { ...gut, id: 'a', datum: 'x' }, { ...gut, id: 'b', anzahl: 0 }, { ...gut, id: 'c', preis: null }, { ...gut, id: '<b>' }, { ...gut, id: 'd', kat: 'x', gebiet: 'y' }],
      strecken: [{ id: 'q', name: 'Q', tickets: [] }, 5],
    },
    einst(),
    D,
  );
  assert.deepEqual(s.fahrten[0], gut);
  assert.equal(s.fahrten.length, 2);
  assert.equal(s.fahrten[1].kat, 'sonstiges');
  assert.equal(s.fahrten[1].gebiet, 'oe');
  assert.equal(s.strecken.length, 0);
  assert.equal(s.einstellungen.tarif, 'eigen');
  assert.equal(s.einstellungen.preis, 99.5);
  assert.equal(s.einstellungen.gebiet, 'tirol');
  assert.deepEqual(s.einstellungen.zeitraum, { von: '', bis: '2027-05-01' });
  for (const muell of [null, 5, 'x', []]) assert.equal(KT.pruefeStand(muell, einst(), D).fahrten.length, 0);
});

test('Leeres Preisfeld ist kein gültiger Preis', () => {
  assert.equal(KT.zahl(''), null);
  assert.equal(KT.zahl('12,50'), 12.5);
  assert.equal(KT.zahl('abc'), null);
});

test('Neue Vorlage: eigene und angepasste Strecken bleiben', () => {
  const t = [{ id: 't', name: 'T', preis: 1 }];
  const s = { vorlage: 1, strecken: [{ id: 'innsbruck-stadt', name: 'Mein IBK', tickets: t, bearbeitet: true }, { id: 'e', name: 'E', tickets: t, eigen: true }, { id: 'weg', name: 'Weg', tickets: t }] };
  assert.equal(KT.aktualisiereVorlage(s, D.STRECKEN, 2), true);
  assert.equal(s.strecken.find((x) => x.id === 'innsbruck-stadt').name, 'Mein IBK');
  assert.ok(s.strecken.some((x) => x.id === 'e'));
  assert.ok(!s.strecken.some((x) => x.id === 'weg'));
  assert.equal(KT.aktualisiereVorlage(s, D.STRECKEN, 2), false);
});
