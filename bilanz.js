/* Reine Logik ohne DOM: Datum, Suche, Serien, Bilanz, Ticketvergleich, Prüfung gespeicherter Daten.
 * Läuft im Browser (window.KT) und in Node (Tests: node --test). */
(function (root) {
  'use strict';

  const TAG = 86400000;
  const MIN_TAGE_PROGNOSE = 14;
  const runde = (n) => Math.round(n * 100) / 100;

  function zahl(v, min = 0, max = 100000) {
    if (v === null || (typeof v === 'string' && !v.trim())) return null;
    const n = typeof v === 'string' ? Number(v.trim().replace(',', '.')) : Number(v);
    if (!Number.isFinite(n)) return null;
    return Math.min(max, Math.max(min, n));
  }

  // ---------- Datum (immer JJJJ-MM-TT; gerechnet wird in UTC, damit die Sommerzeit nichts verschiebt) ----------

  /** Heutiges Datum in der Ortszeit (nicht UTC – sonst kurz nach Mitternacht falsch). */
  function heute(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  const utc = (s) => Date.parse(s + 'T00:00:00Z');
  const ausUtc = (t) => new Date(t).toISOString().slice(0, 10);

  /** Echtes Kalenderdatum? (30. Februar fällt durch) */
  function istDatum(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const t = utc(s);
    return !Number.isNaN(t) && ausUtc(t) === s;
  }

  const plusTage = (s, n) => ausUtc(utc(s) + n * TAG);
  /** Anzahl Tage von … bis, beide mitgezählt. */
  const tageInkl = (von, bis) => Math.round((utc(bis) - utc(von)) / TAG) + 1;

  /** Letzter Gültigkeitstag eines Jahrestickets, das an diesem Tag beginnt. */
  function jahresEnde(von) {
    const d = new Date(utc(von));
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    return ausUtc(d.getTime() - TAG);
  }

  /** Alle Tage im Bereich an den gewählten Wochentagen (0 = Sonntag … 6 = Samstag). */
  function serienDaten(von, bis, wochentage, max = 366) {
    const tage = new Set(wochentage);
    const liste = [];
    for (let d = von; d <= bis && liste.length < max; d = plusTage(d, 1)) {
      if (tage.has(new Date(utc(d)).getUTCDay())) liste.push(d);
    }
    return liste;
  }

  // ---------- Suche ----------

  function normalisiere(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  /** Alle Wörter müssen in Name, Kategorie, Gebiet oder Ticketnamen vorkommen; Reihenfolge ist egal. */
  function sucheStrecken(strecken, kategorien, gebiete, anfrage) {
    const woerter = normalisiere(anfrage).split(' ').filter(Boolean);
    if (!woerter.length) return [];
    const namen = new Map([...kategorien, ...gebiete].map((x) => [x.id, x.name]));
    const treffer = [];
    for (const s of strecken) {
      const name = normalisiere(s.name);
      const text = [name, normalisiere(namen.get(s.kat)), normalisiere(namen.get(s.gebiet)), ...s.tickets.map((t) => normalisiere(t.name))].join(' ');
      if (!woerter.every((w) => text.includes(w))) continue;
      const rang = name.startsWith(woerter[0]) ? 0 : (' ' + name).includes(' ' + woerter[0]) ? 1 : name.includes(woerter[0]) ? 2 : 3;
      treffer.push({ s, rang });
    }
    treffer.sort((a, b) => a.rang - b.rang || a.s.name.localeCompare(b.s.name, 'de'));
    return treffer.map((x) => x.s);
  }

  /** Tages- und Stundenkarten zählen einmal, Einzeltickets sind meist hin & retour. */
  const istTageskarte = (name) => /tag|stunden|\b24 ?h/i.test(name);

  /** Meistgenutzte Kombinationen aus Strecke, Ticket und Anzahl (jeweils mit den Werten der letzten Fahrt). */
  function haeufigeFahrten(fahrten, max = 4) {
    const m = new Map();
    for (const f of fahrten) {
      const key = JSON.stringify([f.streckeId || f.streckeName, f.ticket, f.anzahl]);
      const e = m.get(key) || { anzahlMal: 0, fahrt: f };
      e.anzahlMal += 1;
      if (f.datum >= e.fahrt.datum) e.fahrt = f;
      m.set(key, e);
    }
    return [...m.values()]
      .sort((a, b) => b.anzahlMal - a.anzahlMal || (a.fahrt.datum < b.fahrt.datum ? 1 : -1))
      .slice(0, max)
      .map((e) => e.fahrt);
  }

  // ---------- Bilanz ----------

  const wertFahrt = (f) => runde(f.anzahl * f.preis);

  function imZeitraum(datum, z) {
    return !(z.von && datum < z.von) && !(z.bis && datum > z.bis);
  }

  /** Gebiete, in denen das eingestellte Ticket gilt. */
  function geltung(einst, tarife) {
    const t = tarife.find((x) => x.id === einst.tarif);
    if (t) return t.gilt;
    if (einst.gebiet === 'oe') return ['alle'];
    if (einst.gebiet === 'ost') return ['wien', 'noebgld', 'ost'];
    return [einst.gebiet];
  }
  const deckt = (gilt, gebiet) => gilt.includes('alle') || gilt.includes(gebiet);

  /**
   * Wert der abgedeckten Fahrten (was ohne KlimaTicket bezahlt worden wäre) gegen den Ticketpreis.
   * Fahrten außerhalb des Geltungsbereichs und geplante (künftige) Fahrten zählen nicht mit.
   */
  function berechneBilanz(fahrten, einst, kategorien, tarife, heuteS) {
    const { zeitraum } = einst;
    const kosten = runde(einst.preis);
    const gilt = geltung(einst, tarife);
    const alle = fahrten.filter((f) => imZeitraum(f.datum, zeitraum)).sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
    const bisher = alle.filter((f) => f.datum <= heuteS);
    const liste = bisher.filter((f) => deckt(gilt, f.gebiet));
    const fremd = bisher.filter((f) => !deckt(gilt, f.gebiet));

    const proKat = new Map();
    const proStrecke = new Map();
    const verlauf = [];
    let wert = 0;
    let einzelfahrten = 0;
    for (const f of liste) {
      const w = f.anzahl * f.preis;
      wert = runde(wert + w);
      einzelfahrten += f.anzahl;
      const plus = (map, key, start) => {
        const e = map.get(key) || { ...start, wert: 0, anzahl: 0 };
        e.wert = runde(e.wert + w);
        e.anzahl += f.anzahl;
        map.set(key, e);
      };
      const k = kategorien.find((x) => x.id === f.kat) || kategorien[kategorien.length - 1];
      plus(proKat, k.id, k);
      plus(proStrecke, f.streckeId || 'name:' + f.streckeName, { name: f.streckeName, kat: k.id });
      const letzter = verlauf[verlauf.length - 1];
      if (letzter && letzter.datum === f.datum) letzter.summe = wert;
      else verlauf.push({ datum: f.datum, summe: wert });
    }
    const nachWert = (a, b) => b.wert - a.wert || b.anzahl - a.anzahl;
    const rest = Math.max(0, runde(kosten - wert));
    const schnitt = einzelfahrten ? wert / einzelfahrten : 0;
    const p = kosten > 0 ? verlauf.find((v) => v.summe >= kosten) : null;

    return {
      kosten,
      wert,
      saldo: runde(wert - kosten),
      rest,
      quote: kosten > 0 ? wert / kosten : 0,
      einzelfahrten,
      schnitt: runde(schnitt),
      nochFahrten: rest > 0 && schnitt > 0 ? Math.ceil(runde(rest / schnitt)) : 0,
      kostenProFahrt: einzelfahrten ? runde(kosten / einzelfahrten) : 0,
      gewinnAb: p ? p.datum : null,
      nichtGedeckt: { anzahl: fremd.reduce((s, f) => s + f.anzahl, 0), wert: runde(fremd.reduce((s, f) => s + f.anzahl * f.preis, 0)) },
      geplant: alle.length - bisher.length,
      nachKategorie: [...proKat.values()].sort(nachWert),
      nachStrecke: [...proStrecke.values()].sort(nachWert),
      verlauf,
      prognose: prognose(wert, kosten, zeitraum, heuteS),
    };
  }

  /** Faktor, um den bisherigen Wert auf die ganze Laufzeit hochzurechnen (null = noch zu früh/nicht möglich). */
  function hochrechnung(z, heuteS) {
    if (!z.von || !z.bis || z.bis < z.von || heuteS < z.von) return null;
    const gesamt = tageInkl(z.von, z.bis);
    if (heuteS >= z.bis) return { faktor: 1, bisher: gesamt, gesamt };
    const bisher = tageInkl(z.von, heuteS);
    if (bisher < MIN_TAGE_PROGNOSE) return null;
    return { faktor: gesamt / bisher, bisher, gesamt };
  }

  /** „Bei deinem Tempo“: Wert am Laufzeitende und voraussichtlicher Tag, ab dem es sich rentiert. */
  function prognose(wert, kosten, z, heuteS) {
    const h = hochrechnung(z, heuteS);
    if (!h || h.faktor === 1 || wert <= 0) return null;
    const endwert = runde(wert * h.faktor);
    let ab = null;
    if (wert < kosten && endwert >= kosten) {
      const tag = plusTage(heuteS, Math.ceil(((kosten - wert) * h.bisher) / wert));
      ab = tag > z.bis ? z.bis : tag;
    }
    return { endwert, rentiertAb: ab, lohntSich: endwert >= kosten };
  }

  const VERGLEICHBAR = { voll: ['voll'], erm: ['erm'], s75: ['s75', 'erm'], familie: ['familie', 'voll'] };

  /**
   * Was hätten dieselben Fahrten mit den anderen KlimaTickets gekostet?
   * Gesamt = Ticketpreis + Einzeltickets für Fahrten außerhalb des Geltungsbereichs.
   * Ab zwei Wochen Laufzeit auf die ganze Gültigkeit hochgerechnet, sonst nur bisherige Fahrten.
   */
  function vergleicheTickets(fahrten, einst, tarife, heuteS) {
    const liste = fahrten.filter((f) => imZeitraum(f.datum, einst.zeitraum) && f.datum <= heuteS);
    if (!liste.length) return null;
    const h = hochrechnung(einst.zeitraum, heuteS);
    const faktor = h ? h.faktor : 1;
    const offenBei = (gilt) => runde(faktor * liste.reduce((s, f) => s + (deckt(gilt, f.gebiet) ? 0 : f.anzahl * f.preis), 0));

    const eigener = tarife.find((t) => t.id === einst.tarif);
    const arten = VERGLEICHBAR[eigener ? eigener.art : 'voll'];
    const zeilen = [{ id: 'ohne', name: 'Ohne KlimaTicket', preis: 0, offen: offenBei([]) }];
    const eigenGilt = geltung(einst, tarife);
    zeilen.push({ id: einst.tarif, name: eigener ? eigener.kurz : 'Mein Ticket', preis: runde(einst.preis), offen: offenBei(eigenGilt), meins: true, teil: !!(eigener && eigener.teil) });
    for (const t of tarife) {
      if (t.id === einst.tarif || t.alt || !arten.includes(t.art)) continue;
      // Regionale Tickets nur, wenn sie wenigstens eine Fahrt abdecken
      if (!liste.some((f) => deckt(t.gilt, f.gebiet))) continue;
      zeilen.push({ id: t.id, name: t.kurz, preis: t.preis, offen: offenBei(t.gilt), teil: !!t.teil });
    }
    for (const z of zeilen) z.gesamt = runde(z.preis + z.offen);
    zeilen.sort((a, b) => a.gesamt - b.gesamt || (a.meins ? -1 : b.meins ? 1 : 0));
    return { zeilen, hochgerechnet: faktor > 1 };
  }

  // ---------- Prüfung gespeicherter / importierter Daten ----------

  const text = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const ID_RE = /^[a-z0-9_-]{1,64}$/i;
  const gueltigeId = (v) => (typeof v === 'string' && ID_RE.test(v) ? v : null);
  const objekt = (v) => (v && typeof v === 'object' ? v : {});
  const kennt = (liste, id) => liste.some((x) => x.id === id);

  function pruefeTicket(roh) {
    const t = objekt(roh);
    const id = gueltigeId(t.id);
    const name = text(t.name, 80);
    const preis = zahl(t.preis, 0, 10000);
    return id && name && preis !== null ? { id, name, preis } : null;
  }

  function pruefeStrecke(roh, d) {
    const s = objekt(roh);
    const id = gueltigeId(s.id);
    const name = text(s.name, 80);
    const tickets = (Array.isArray(s.tickets) ? s.tickets : []).slice(0, 30).map(pruefeTicket).filter(Boolean);
    if (!id || !name || !tickets.length) return null;
    const strecke = {
      id,
      name,
      kat: kennt(d.KATEGORIEN, s.kat) ? s.kat : 'sonstiges',
      gebiet: kennt(d.GEBIETE, s.gebiet) ? s.gebiet : 'oe',
      tickets,
      hinweis: text(s.hinweis, 300),
    };
    if (s.eigen === true) strecke.eigen = true;
    else if (s.bearbeitet === true) strecke.bearbeitet = true;
    return strecke;
  }

  function pruefeFahrt(roh, d) {
    const f = objekt(roh);
    const id = gueltigeId(f.id);
    const streckeName = text(f.streckeName, 80);
    const anzahl = zahl(f.anzahl, 0, 50);
    const preis = zahl(f.preis, 0, 10000);
    if (!id || !streckeName || !istDatum(f.datum) || preis === null || !anzahl || Math.round(anzahl) < 1) return null;
    const fahrt = {
      id,
      datum: f.datum,
      streckeId: gueltigeId(f.streckeId) || '',
      streckeName,
      kat: kennt(d.KATEGORIEN, f.kat) ? f.kat : 'sonstiges',
      gebiet: kennt(d.GEBIETE, f.gebiet) ? f.gebiet : 'oe',
      ticket: text(f.ticket, 80),
      anzahl: Math.round(anzahl),
      preis,
    };
    if (gueltigeId(f.serie)) fahrt.serie = f.serie;
    return fahrt;
  }

  function pruefeEinstellungen(roh, vorgabe, d) {
    const s = JSON.parse(JSON.stringify(vorgabe));
    const e = objekt(roh);
    if (e.tarif === 'eigen' || kennt(d.TARIFE, e.tarif)) s.tarif = e.tarif;
    // Unbekannter Tarif (z. B. aus neuerer Version): Preis und Gebiet bleiben als „Anderes Ticket“ erhalten
    else if (typeof e.tarif === 'string') s.tarif = 'eigen';
    if (kennt(d.GEBIETE, e.gebiet)) s.gebiet = e.gebiet;
    const preis = zahl(e.preis === undefined ? null : e.preis, 0, 10000);
    if (preis !== null) s.preis = preis;
    if (e.zeitraum && typeof e.zeitraum === 'object') {
      s.zeitraum.von = istDatum(e.zeitraum.von) ? e.zeitraum.von : '';
      s.zeitraum.bis = istDatum(e.zeitraum.bis) ? e.zeitraum.bis : '';
    }
    if (['auto', 'light', 'dark'].includes(e.theme)) s.theme = e.theme;
    if (e.eingerichtet === true) s.eingerichtet = true;
    return s;
  }

  /** Prüft einen kompletten Datenstand (localStorage oder Backup). Ungültige Einträge fallen weg. */
  function pruefeStand(roh, vorgabe, d) {
    const r = objekt(roh);
    const sammle = (liste, max, pruefe) => {
      const m = new Map();
      for (const x of (Array.isArray(liste) ? liste : []).slice(0, max)) {
        const g = pruefe(x, d);
        if (g && !m.has(g.id)) m.set(g.id, g);
      }
      return [...m.values()];
    };
    return {
      version: 1,
      vorlage: Number.isInteger(r.vorlage) && r.vorlage > 0 && r.vorlage < 1000 ? r.vorlage : 1,
      einstellungen: pruefeEinstellungen(r.einstellungen, vorgabe, d),
      strecken: sammle(r.strecken, 2000, pruefeStrecke),
      fahrten: sammle(r.fahrten, 20000, pruefeFahrt),
    };
  }

  /** Neue Strecken-Vorlage übernehmen; eigene und angepasste Strecken sowie alle Fahrten bleiben. */
  function aktualisiereVorlage(stand, vorlage, version) {
    if (stand.vorlage >= version) return false;
    const behalten = new Map(stand.strecken.filter((s) => s.eigen || s.bearbeitet).map((s) => [s.id, s]));
    const neu = JSON.parse(JSON.stringify(vorlage)).map((s) => behalten.get(s.id) || s);
    const ids = new Set(neu.map((s) => s.id));
    stand.strecken = [...neu, ...[...behalten.values()].filter((s) => !ids.has(s.id))];
    stand.vorlage = version;
    return true;
  }

  const api = {
    runde, zahl, heute, istDatum, plusTage, tageInkl, jahresEnde, serienDaten, sucheStrecken, istTageskarte, haeufigeFahrten,
    wertFahrt, imZeitraum, geltung, deckt, berechneBilanz, vergleicheTickets, pruefeStand, aktualisiereVorlage,
  };
  root.KT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
