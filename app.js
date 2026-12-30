(function () {
  'use strict';

  const D = window.KT_DATEN;
  const KT = window.KT;
  const { TARIFE, GEBIETE, KATEGORIEN, STRECKEN, VORLAGE_VERSION } = D;
  const SPEICHER = 'klimaticketbilanz-v1';

  function vorgabe() {
    const von = KT.heute();
    const t = TARIFE.find((x) => x.id === 'tirol');
    return { tarif: t.id, preis: t.preis, gebiet: 'tirol', zeitraum: { von, bis: KT.jahresEnde(von) }, theme: 'auto', eingerichtet: false };
  }

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const kopie = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const neueId = (p = '') => p + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

  const euro = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' });
  const euro0 = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const fmt = (n) => euro.format(n);
  const fmt0 = (n) => euro0.format(n);
  const fmtSigned = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + euro.format(Math.abs(n));
  const prozent = (q) => Math.round(q * 100) + ' %';
  const preisText = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
  const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

  const alsDatum = (s) => new Date(s + 'T00:00:00');
  const datum = (s, o) => alsDatum(s).toLocaleDateString('de-AT', o);
  const datumLang = (s) => datum(s, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  const datumMitJahr = (s) => datum(s, { day: 'numeric', month: 'short', year: 'numeric' });
  const datumKurz = (s) => datum(s, { weekday: 'short', day: 'numeric', month: 'short' });
  const kat = (id) => KATEGORIEN.find((k) => k.id === id) || KATEGORIEN[KATEGORIEN.length - 1];
  const gebietName = (id) => (GEBIETE.find((g) => g.id === id) || GEBIETE[GEBIETE.length - 1]).name;
  const meinTarif = () => TARIFE.find((t) => t.id === stand.einstellungen.tarif);
  const ticketName = () => (meinTarif() ? (meinTarif().id.startsWith('vor-') ? meinTarif().kurz : 'KlimaTicket ' + meinTarif().kurz) : 'Mein Ticket');
  const abgedeckt = (gebiet) => KT.deckt(KT.geltung(stand.einstellungen, TARIFE), gebiet);

  // ---------- Zustand ----------

  let stand = laden();

  function neuerStand() {
    const s = KT.pruefeStand(null, vorgabe(), D);
    s.strecken = kopie(STRECKEN);
    s.vorlage = VORLAGE_VERSION;
    return s;
  }

  function laden() {
    let roh = null;
    try {
      roh = JSON.parse(localStorage.getItem(SPEICHER) || 'null');
    } catch {
      roh = null;
    }
    if (!roh || !Array.isArray(roh.strecken)) return neuerStand();
    const s = KT.pruefeStand(roh, vorgabe(), D);
    KT.aktualisiereVorlage(s, STRECKEN, VORLAGE_VERSION);
    return s;
  }

  function speichern() {
    try {
      localStorage.setItem(SPEICHER, JSON.stringify(stand));
      return true;
    } catch {
      toast('Speichern fehlgeschlagen – ist der Speicher voll oder privat?');
      return false;
    }
  }

  // ---------- Navigation ----------

  let aktuelleAnsicht = 'erfassen';
  function zeige(view) {
    aktuelleAnsicht = view;
    $$('.view').forEach((v) => (v.dataset.active = String(v.id === 'view-' + view)));
    $$('.nav-btn').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    if (view === 'erfassen') renderErfassen();
    if (view === 'bilanz') renderBilanz();
    if (view === 'fahrten') renderFahrten();
    if (view === 'einstellungen') renderEinstellungen();
    window.scrollTo({ top: 0 });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) zeige(b.dataset.view);
  });

  // ---------- Toast & Rückfrage ----------

  let toastTimer;
  function toast(text, rueckgaengig = null) {
    const t = $('#toast');
    $('#toast-text').textContent = text;
    const u = $('#toast-undo');
    u.hidden = !rueckgaengig;
    u.onclick = () => {
      t.hidden = true;
      rueckgaengig();
    };
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), rueckgaengig ? 6000 : 3500);
  }

  /** Liefert false, 'ja' oder 'alle' (nur wenn ein zweiter Knopf angeboten wird). */
  function frage(titel, text, ok, alle = '') {
    const d = $('#confirm-dialog');
    $('#confirm-titel').textContent = titel;
    $('#confirm-text').textContent = text;
    $('#confirm-ja').textContent = ok;
    $('#confirm-alle').textContent = alle;
    $('#confirm-alle').hidden = !alle;
    d.showModal();
    return new Promise((resolve) => {
      const fertig = (wert) => {
        d.close();
        resolve(wert);
      };
      $('#confirm-ja').onclick = () => fertig('ja');
      $('#confirm-alle').onclick = () => fertig('alle');
      $('#confirm-nein').onclick = () => fertig(false);
      d.oncancel = () => resolve(false);
    });
  }

  // ---------- Fahrten speichern ----------

  /** Hinweis, warum eine gerade gespeicherte Fahrt (noch) nicht zählt. */
  function zaehltNicht(f) {
    if (!KT.imZeitraum(f.datum, stand.einstellungen.zeitraum)) return 'liegt außerhalb der Gültigkeit deines Tickets';
    if (f.datum > KT.heute()) return 'zählt erst ab dem Fahrtag';
    if (!abgedeckt(f.gebiet)) return 'dein Ticket gilt dort nicht';
    return '';
  }

  function fahrtenHinzu(neue) {
    stand.fahrten.push(...neue);
    if (!speichern()) return;
    const ids = new Set(neue.map((f) => f.id));
    nachAenderung();
    const summe = neue.reduce((s, f) => s + KT.wertFahrt(f), 0);
    const warnung = neue.length === 1 ? zaehltNicht(neue[0]) : '';
    toast(
      `${neue.length > 1 ? neue.length + ' Tage' : 'Gespeichert'}: ${fmt(summe)}${warnung ? ' – ' + warnung : ''}`,
      () => {
        stand.fahrten = stand.fahrten.filter((f) => !ids.has(f.id));
        speichern();
        nachAenderung();
        toast('Rückgängig gemacht');
      },
    );
  }

  function nachAenderung() {
    renderHeader();
    if (aktuelleAnsicht === 'erfassen') renderErfassen();
    if (aktuelleAnsicht === 'fahrten') renderFahrten();
    if (aktuelleAnsicht === 'bilanz') renderBilanz();
  }

  // ---------- Erfassen: Datum ----------

  const datumFeld = $('#f-datum');
  let autoDatum = KT.heute();
  datumFeld.value = autoDatum;
  const datumHinweis = () => ($('#f-heute').hidden = datumFeld.value === KT.heute());
  function datumAufHeute() {
    datumFeld.value = autoDatum = KT.heute();
    datumHinweis();
    renderSumme();
  }
  datumFeld.addEventListener('change', () => {
    datumHinweis();
    renderSumme();
  });
  $('#f-heute').addEventListener('click', datumAufHeute);
  // App bleibt am Handy oft tagelang offen: automatisch gesetztes Datum beim Zurückkommen nachziehen
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!form.editId && datumFeld.value === autoDatum && autoDatum !== KT.heute()) datumAufHeute();
    datumHinweis();
    nachAenderung();
  });

  // ---------- Erfassen: Schnellwahl & Suche ----------

  const sucheFeld = $('#f-suche');
  let katFilter = '';

  function renderErfassen() {
    const e = stand.einstellungen;
    $('#einrichten').hidden = e.eingerichtet;
    $('#e-ticket').textContent = `${ticketName()} um ${fmt(e.preis)}`;
    $('#e-von').textContent = e.zeitraum.von ? datumMitJahr(e.zeitraum.von) : 'offen';
    renderSchnell();
    renderKatChips();
    renderTreffer();
    renderZuletzt();
  }
  $('#e-passt').addEventListener('click', () => {
    stand.einstellungen.eingerichtet = true;
    speichern();
    renderErfassen();
  });

  const anzahlText = (f) => (KT.istTageskarte(f.ticket) ? `${f.anzahl} ×` : f.anzahl === 1 ? 'einfach' : f.anzahl === 2 ? 'hin & retour' : `${f.anzahl} Fahrten`);

  let schnell = [];
  function renderSchnell() {
    schnell = KT.haeufigeFahrten(stand.fahrten);
    $('#schnell').hidden = !schnell.length || !!form.strecke;
    $('#schnell-list').innerHTML = schnell
      .map(
        (f, i) => `<button type="button" class="schnell-btn" data-schnell="${i}">
          <span aria-hidden="true">${kat(f.kat).icon}</span>
          <span class="s-text"><strong>${esc(f.streckeName)}</strong><span>${esc(f.ticket)} · ${anzahlText(f)}</span></span>
          <span class="s-plus">+ ${fmt(KT.wertFahrt(f))}</span></button>`,
      )
      .join('');
  }
  $('#schnell-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-schnell]');
    if (!b) return;
    if (!KT.istDatum(datumFeld.value)) return toast('Bitte ein gültiges Datum wählen.');
    const { serie, ...f } = schnell[Number(b.dataset.schnell)];
    // Aktueller Preis der Strecke, falls er inzwischen geändert wurde
    const s = stand.strecken.find((x) => x.id === f.streckeId);
    const t = s && s.tickets.find((x) => x.name === f.ticket);
    fahrtenHinzu([{ ...f, id: neueId(), datum: datumFeld.value, preis: t ? t.preis : f.preis }]);
  });

  function renderKatChips() {
    $('#kat-chips').innerHTML = KATEGORIEN.map(
      (k) => `<button type="button" class="chip" data-kat="${k.id}" aria-pressed="${katFilter === k.id}">${k.icon} ${esc(k.name)}</button>`,
    ).join('');
  }
  $('#kat-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kat]');
    if (!b) return;
    katFilter = katFilter === b.dataset.kat ? '' : b.dataset.kat;
    renderKatChips();
    renderTreffer();
  });

  const abPreis = (s) => {
    const p = s.tickets.map((t) => t.preis).filter((x) => x > 0);
    return p.length ? 'ab ' + fmt(Math.min(...p)) : 'Preis fehlt';
  };

  function renderTreffer() {
    const anfrage = sucheFeld.value.trim();
    const alle = [...stand.strecken].sort((a, b) => (b.eigen ? 1 : 0) - (a.eigen ? 1 : 0) || a.name.localeCompare(b.name, 'de'));
    let treffer = anfrage ? KT.sucheStrecken(stand.strecken, KATEGORIEN, GEBIETE, anfrage) : katFilter ? alle : [];
    if (katFilter) treffer = treffer.filter((s) => s.kat === katFilter);
    let html = treffer
      .slice(0, 30)
      .map(
        (s) => `<li><button type="button" class="result-item" data-strecke="${esc(s.id)}">
        <span class="r-icon" aria-hidden="true">${kat(s.kat).icon}</span>
        <span class="r-text"><strong>${esc(s.name)}</strong><span>${esc(gebietName(s.gebiet))}</span></span>
        <span class="muted small">${abPreis(s)}</span></button></li>`,
      )
      .join('');
    if (anfrage || katFilter) {
      html += `<li><button type="button" class="result-item neu" data-neu="1">
        <span class="r-icon" aria-hidden="true">＋</span>
        <span class="r-text"><strong>${anfrage ? `„${esc(anfrage)}“ als neue Strecke` : 'Neue Strecke anlegen'}</strong><span>Name und Preis eingeben</span></span></button></li>`;
    }
    $('#result-list').innerHTML = html;
  }
  sucheFeld.addEventListener('input', renderTreffer);
  sucheFeld.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const erster = $('#result-list .result-item');
    if (erster) erster.click();
  });
  $('#result-list').addEventListener('click', (e) => {
    const b = e.target.closest('.result-item');
    if (!b) return;
    if (b.dataset.neu) return oeffneDialog(null, sucheFeld.value.trim(), (s) => waehleStrecke(s));
    const s = stand.strecken.find((x) => x.id === b.dataset.strecke);
    if (s) waehleStrecke(s);
  });

  // ---------- Erfassen: Formular ----------

  const form = { strecke: null, ticketId: '', anzahl: 2, editId: null };
  const preisFeld = $('#f-preis');
  const WOCHENTAGE = [[1, 'Mo'], [2, 'Di'], [3, 'Mi'], [4, 'Do'], [5, 'Fr'], [6, 'Sa'], [0, 'So']];
  let serienTage = new Set([1, 2, 3, 4, 5]);

  const aktuellesTicket = () => form.strecke.tickets.find((t) => t.id === form.ticketId) || form.strecke.tickets[0];

  function waehleStrecke(s, werte = null) {
    form.strecke = s;
    const t = (werte && s.tickets.find((x) => x.id === werte.ticketId)) || s.tickets[0];
    form.ticketId = t.id;
    form.anzahl = werte ? werte.anzahl : KT.istTageskarte(t.name) ? 1 : 2;
    preisFeld.value = preisText(werte ? werte.preis : t.preis);
    $('#f-icon').textContent = kat(s.kat).icon;
    $('#f-name').textContent = s.name;
    $('#f-sub').textContent = `${kat(s.kat).name} · ${gebietName(s.gebiet)}`;
    $('#f-hinweis').hidden = !s.hinweis;
    $('#f-hinweis').textContent = s.hinweis || '';
    $('#f-gebiet-warnung').hidden = abgedeckt(s.gebiet);
    $('#f-gebiet-warnung').textContent = `${ticketName()} deckt diese Fahrt nicht ab. Sie zählt nicht zur Bilanz, fließt aber in den Ticketvergleich ein.`;
    $('#f-strecke-bearbeiten').hidden = !stand.strecken.includes(s);
    $('#f-serie-box').hidden = !!form.editId;
    renderTicketChips();
    renderStepper();
    $('#fahrt-form').hidden = false;
    $('#schnell').hidden = true;
    sucheFeld.value = '';
    katFilter = '';
    renderKatChips();
    renderTreffer();
    $('#fahrt-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderTicketChips() {
    $('#f-tickets').innerHTML = form.strecke.tickets
      .map((t) => `<button type="button" class="chip" data-ticket="${esc(t.id)}" aria-pressed="${t.id === form.ticketId}"><span>${esc(t.name)}</span><small>${t.preis > 0 ? fmt(t.preis) : 'Preis fehlt'}</small></button>`)
      .join('');
  }
  $('#f-tickets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ticket]');
    if (!b) return;
    const vorher = KT.istTageskarte(aktuellesTicket().name);
    form.ticketId = b.dataset.ticket;
    const t = aktuellesTicket();
    const jetzt = KT.istTageskarte(t.name);
    if (vorher !== jetzt) form.anzahl = jetzt ? 1 : 2;
    preisFeld.value = preisText(t.preis);
    renderTicketChips();
    renderStepper();
  });

  function renderStepper() {
    $('#f-anzahl').textContent = form.anzahl;
    $('#f-anzahl-text').textContent = anzahlText({ ticket: aktuellesTicket().name, anzahl: form.anzahl });
    $('#f-stepper [data-step="-1"]').disabled = form.anzahl <= 1;
    $('#f-stepper [data-step="1"]').disabled = form.anzahl >= 20;
    renderSumme();
  }
  $('#f-stepper').addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    form.anzahl = Math.max(1, Math.min(20, form.anzahl + Number(b.dataset.step)));
    renderStepper();
  });
  preisFeld.addEventListener('input', renderSumme);

  const serieAktiv = () => $('#f-serie').checked && !form.editId;

  /** Tage der Serie ohne jene, an denen dieselbe Strecke schon erfasst ist. */
  function serienTageOffen() {
    const bis = $('#f-serie-bis').value;
    if (!KT.istDatum(datumFeld.value) || !KT.istDatum(bis)) return [];
    const belegt = new Set(stand.fahrten.filter((f) => f.streckeId === form.strecke.id).map((f) => f.datum));
    return KT.serienDaten(datumFeld.value, bis, serienTage).filter((d) => !belegt.has(d));
  }

  function renderWochentage() {
    $('#f-wochentage').innerHTML = WOCHENTAGE.map(([n, name]) => `<button type="button" class="chip" data-tag="${n}" aria-pressed="${serienTage.has(n)}">${name}</button>`).join('');
  }
  $('#f-wochentage').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    const n = Number(b.dataset.tag);
    if (!serienTage.delete(n)) serienTage.add(n);
    renderWochentage();
    renderSumme();
  });
  $('#f-serie').addEventListener('change', () => {
    const an = $('#f-serie').checked;
    $('#f-serie-felder').hidden = !an;
    if (an && !$('#f-serie-bis').value) {
      const ab = KT.istDatum(datumFeld.value) ? datumFeld.value : KT.heute();
      // Rückwirkend: bis heute; sonst die nächsten vier Wochen
      $('#f-serie-bis').value = ab < KT.heute() ? KT.heute() : KT.plusTage(ab, 27);
    }
    renderSumme();
  });
  $('#f-serie-bis').addEventListener('change', renderSumme);

  function renderSumme() {
    if (!form.strecke) return;
    const preis = KT.zahl(preisFeld.value, 0, 10000);
    const tage = serieAktiv() ? serienTageOffen().length : 1;
    $('#f-summe-label').textContent = serieAktiv() ? `Wert von ${mz(tage, 'Tag', 'Tagen')}` : 'Wert dieser Fahrt';
    $('#f-summe').textContent = preis === null ? '–' : fmt(KT.wertFahrt({ anzahl: form.anzahl * tage, preis }));
    $('#f-speichern').disabled = !preis || !tage;
    $('#f-speichern').textContent = form.editId ? 'Änderung speichern' : serieAktiv() ? `${mz(tage, 'Tag', 'Tage')} eintragen` : 'Fahrt speichern';
    const h = $('#f-preis-hint');
    h.classList.toggle('warnung', !preis);
    h.textContent = preis ? 'Richtpreis ohne Gewähr. Mit Vorteilscard den ermäßigten Preis eintragen – die App merkt ihn sich.' : '⚠ Kein Preis hinterlegt – bitte eintragen, was die einfache Fahrt kostet.';
  }

  function formSchliessen() {
    form.strecke = null;
    form.editId = null;
    $('#fahrt-form').hidden = true;
    $('#f-abbrechen').hidden = true;
    $('#f-serie').checked = false;
    $('#f-serie-felder').hidden = true;
    $('#f-serie-bis').value = '';
    $('#h-erfassen').textContent = 'Fahrt erfassen';
    datumAufHeute();
  }
  $('#f-wechseln').addEventListener('click', () => {
    formSchliessen();
    renderErfassen();
  });
  $('#f-abbrechen').addEventListener('click', () => {
    formSchliessen();
    zeige('fahrten');
  });
  $('#f-strecke-bearbeiten').addEventListener('click', () => {
    oeffneDialog(form.strecke, '', (s) => {
      const t = s.tickets.find((x) => x.id === form.ticketId) || s.tickets[0];
      waehleStrecke(s, { ticketId: t.id, anzahl: form.anzahl, preis: t.preis });
    });
  });

  $('#fahrt-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const preis = KT.zahl(preisFeld.value, 0, 10000);
    if (!form.strecke || !preis) return;
    if (!KT.istDatum(datumFeld.value)) return toast('Bitte ein gültiges Datum wählen.');
    const s = form.strecke;
    const t = aktuellesTicket();
    const basis = { streckeId: s.id, streckeName: s.name, kat: s.kat, gebiet: s.gebiet, ticket: t.name, anzahl: form.anzahl, preis };

    // Korrigierten Preis für das nächste Mal merken
    const gespeichert = stand.strecken.find((x) => x.id === s.id);
    const tk = gespeichert && gespeichert.tickets.find((x) => x.id === t.id);
    if (tk && tk.preis !== preis && !form.editId) {
      tk.preis = preis;
      if (!gespeichert.eigen) gespeichert.bearbeitet = true;
    }

    if (form.editId) {
      const id = form.editId;
      stand.fahrten = stand.fahrten.map((f) => (f.id === id ? { ...basis, id, datum: datumFeld.value, ...(f.serie ? { serie: f.serie } : {}) } : f));
      speichern();
      formSchliessen();
      renderHeader();
      zeige('fahrten');
      return toast('Änderung gespeichert');
    }
    const serie = neueId('s-');
    const neue = serieAktiv()
      ? serienTageOffen().map((d) => ({ ...basis, id: neueId(), datum: d, serie }))
      : [{ ...basis, id: neueId(), datum: datumFeld.value }];
    if (!neue.length) return;
    formSchliessen();
    fahrtenHinzu(neue);
  });

  function bearbeiteFahrt(id) {
    const f = stand.fahrten.find((x) => x.id === id);
    if (!f) return;
    let s = stand.strecken.find((x) => x.id === f.streckeId);
    let t = s && s.tickets.find((x) => x.name === f.ticket);
    // Strecke gelöscht oder verändert: aus der Fahrt nachbilden, damit Bearbeiten nichts umschreibt
    if (!t || s.name !== f.streckeName || s.gebiet !== f.gebiet || s.kat !== f.kat) {
      t = { id: 'fahrt', name: f.ticket || 'Ticket', preis: f.preis };
      s = { id: f.streckeId, name: f.streckeName, kat: f.kat, gebiet: f.gebiet, hinweis: '', tickets: [t, ...(s ? s.tickets.filter((x) => x.name !== t.name) : [])] };
    }
    form.editId = f.id;
    form.strecke = s;
    zeige('erfassen');
    datumFeld.value = f.datum;
    datumHinweis();
    waehleStrecke(s, { ticketId: t.id, anzahl: f.anzahl, preis: f.preis });
    $('#f-abbrechen').hidden = false;
    $('#h-erfassen').textContent = 'Fahrt bearbeiten';
  }

  async function loescheFahrt(id) {
    const f = stand.fahrten.find((x) => x.id === id);
    if (!f) return;
    const gruppe = f.serie ? stand.fahrten.filter((x) => x.serie === f.serie).length : 0;
    const antwort = await frage(
      'Fahrt löschen?',
      `${f.streckeName} am ${datumLang(f.datum)} (${fmt(KT.wertFahrt(f))})${gruppe > 1 ? ` gehört zu einer Serie mit ${gruppe} Tagen.` : ' wird gelöscht.'}`,
      gruppe > 1 ? 'Nur diese' : 'Löschen',
      gruppe > 1 ? `Alle ${gruppe}` : '',
    );
    if (!antwort) return;
    const weg = stand.fahrten.filter((x) => x.id === id || (antwort === 'alle' && x.serie === f.serie));
    const ids = new Set(weg.map((x) => x.id));
    stand.fahrten = stand.fahrten.filter((x) => !ids.has(x.id));
    speichern();
    nachAenderung();
    toast(`${mz(weg.length, 'Fahrt', 'Fahrten')} gelöscht`, () => {
      stand.fahrten.push(...weg);
      speichern();
      nachAenderung();
    });
  }

  // ---------- Fahrtenlisten ----------

  const STIFT = $('#f-strecke-bearbeiten').innerHTML;
  const EIMER =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

  function fahrtHtml(f, mitAktionen) {
    const status = !KT.imZeitraum(f.datum, stand.einstellungen.zeitraum) ? 'außerhalb der Gültigkeit' : f.datum > KT.heute() ? 'geplant' : !abgedeckt(f.gebiet) ? 'nicht abgedeckt' : '';
    return `<li class="besuch-item${status ? ' blass' : ''}">
      <span class="b-icon" aria-hidden="true">${kat(f.kat).icon}</span>
      <span class="b-text"><strong>${esc(f.streckeName)}</strong><span>${datumKurz(f.datum)} · ${anzahlText(f)} · ${esc(f.ticket)}${status ? ` · <em>${status}</em>` : ''}</span></span>
      <span class="b-rechts"><span class="b-wert">${fmt(KT.wertFahrt(f))}</span>${mitAktionen ? `<span class="b-actions"><button class="icon-btn" data-edit="${esc(f.id)}" aria-label="Bearbeiten">${STIFT}</button><button class="icon-btn" data-del="${esc(f.id)}" aria-label="Löschen">${EIMER}</button></span>` : ''}</span>
    </li>`;
  }

  const sortiertNeu = () => [...stand.fahrten].sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0));

  function renderZuletzt() {
    const liste = sortiertNeu().filter((f) => f.datum <= KT.heute()).slice(0, 4);
    $('#zuletzt-list').innerHTML = liste.length ? liste.map((f) => fahrtHtml(f, false)).join('') : '<li class="leer">Noch nichts erfasst – such oben deine erste Strecke.</li>';
  }

  function renderFahrten() {
    const gruppen = new Map();
    for (const f of sortiertNeu()) {
      const m = f.datum.slice(0, 7);
      if (!gruppen.has(m)) gruppen.set(m, []);
      gruppen.get(m).push(f);
    }
    $('#fahrten-leer').hidden = gruppen.size > 0;
    $('#fahrten-gruppen').innerHTML = [...gruppen.entries()]
      .map(([m, fs]) => {
        const summe = fs.reduce((s, f) => s + KT.wertFahrt(f), 0);
        return `<div class="monat-head"><span>${datum(m + '-01', { month: 'long', year: 'numeric' })}</span><span class="num">${mz(fs.length, 'Eintrag', 'Einträge')} · ${fmt(summe)}</span></div>
          <div class="card"><ul class="besuch-list">${fs.map((f) => fahrtHtml(f, true)).join('')}</ul></div>`;
      })
      .join('');
  }
  $('#fahrten-gruppen').addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) return bearbeiteFahrt(ed.dataset.edit);
    const del = e.target.closest('[data-del]');
    if (del) loescheFahrt(del.dataset.del);
  });

  // ---------- Bilanz ----------

  const aktuelleBilanz = () => KT.berechneBilanz(stand.fahrten, stand.einstellungen, KATEGORIEN, TARIFE, KT.heute());

  function renderHeader(bil = aktuelleBilanz()) {
    const p = $('#header-saldo');
    p.textContent = fmtSigned(bil.saldo);
    p.className = 'saldo-pill ' + (bil.saldo >= 0 ? 'plus' : 'minus');
    p.setAttribute('aria-label', `Bilanz ${fmtSigned(bil.saldo)} – Details ansehen`);
  }

  const ICON_OK =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const ICON_WEG =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';

  function renderBilanz() {
    const bil = aktuelleBilanz();
    const { zeitraum: z } = stand.einstellungen;
    renderHeader(bil);

    $('#b-zeitraum').textContent = `${ticketName()} · ${z.von ? datumMitJahr(z.von) : 'Anfang'} – ${z.bis ? datumMitJahr(z.bis) : 'offen'}`;

    const plus = bil.kosten > 0 && bil.saldo >= 0;
    $('#b-status').className = 'hero-status ' + (plus ? 'plus' : 'minus');
    $('#b-status').innerHTML = plus ? `${ICON_OK} Hat sich rentiert` : `${ICON_WEG} Noch nicht rentiert`;
    $('#b-saldo').className = 'hero-zahl ' + (plus ? 'plus' : '');
    $('#b-saldo').textContent = plus ? fmtSigned(bil.saldo) : fmt(bil.rest);
    $('#b-saldo-sub').textContent = plus
      ? `gespart – in der Gewinnzone seit ${datumLang(bil.gewinnAb)}`
      : bil.kosten > 0
        ? 'fehlen noch bis zum Ticketpreis'
        : 'Trag unter „Mehr“ den Ticketpreis ein';
    const skala = Math.max(1, bil.quote);
    $('#b-meter-fill').style.width = (bil.quote / skala) * 100 + '%';
    $('#b-meter-fill').className = 'meter-fill' + (plus ? ' plus' : '');
    $('#b-meter-mark').style.left = 100 / skala + '%';
    $('#b-meter').setAttribute('aria-label', `${prozent(bil.quote)} des Ticketpreises eingefahren`);
    $('#b-quote').innerHTML = bil.kosten > 0 ? `<strong>${prozent(bil.quote)}</strong> des Ticketpreises eingefahren` : '';

    const pr = bil.prognose;
    $('#b-prognose').hidden = !pr;
    if (pr) {
      $('#b-prognose').innerHTML = (pr.lohntSich
        ? `${pr.rentiertAb ? `Bei deinem Tempo rentiert es sich ab etwa <strong>${datumMitJahr(pr.rentiertAb)}</strong>. ` : ''}Bis zum Ende kommst du auf rund <strong>${fmt0(pr.endwert)}</strong>.`
        : `Bei deinem Tempo kommst du bis zum Ende nur auf rund <strong>${fmt0(pr.endwert)}</strong> – das Ticket würde sich nicht rentieren.`) +
        `<br><span class="muted small">Hochgerechnet aus allen Tagen seit ${datumMitJahr(z.von)}. Fehlen Fahrten, trag sie nach.</span>`;
    }

    const ng = bil.nichtGedeckt;
    $('#b-fremd').hidden = !ng.anzahl;
    $('#b-fremd').textContent = `${mz(ng.anzahl, 'Fahrt', 'Fahrten')} im Wert von ${fmt(ng.wert)} ${ng.anzahl === 1 ? 'liegt' : 'liegen'} außerhalb deines Tickets und ${ng.anzahl === 1 ? 'zählt' : 'zählen'} hier nicht mit.`;

    $('#b-kosten').textContent = fmt(bil.kosten);
    const tageGesamt = z.von && z.bis && z.bis >= z.von ? KT.tageInkl(z.von, z.bis) : 0;
    $('#b-kosten-sub').textContent = tageGesamt ? `${fmt(bil.kosten / tageGesamt)} pro Tag` : '';
    $('#b-wert').textContent = fmt(bil.wert);
    $('#b-wert-sub').textContent = mz(bil.einzelfahrten, 'Fahrt', 'Fahrten') + (bil.geplant ? ` · ${bil.geplant} geplant` : '');

    $('#b-kennzahlen').innerHTML = [
      ['Ø Einzelpreis', bil.einzelfahrten ? fmt(bil.schnitt) : '–', 'je Fahrt'],
      ['Mit Ticket', bil.einzelfahrten ? fmt(bil.kostenProFahrt) : '–', 'je Fahrt bisher'],
      bil.rest > 0 ? ['Noch nötig', bil.nochFahrten ? '≈ ' + bil.nochFahrten : '–', 'Fahrten à Ø'] : ['Ersparnis', bil.kosten > 0 ? prozent(bil.saldo / bil.kosten) : '–', 'vom Ticketpreis'],
    ]
      .map(([l, w, s]) => `<div class="kennzahl"><div class="k-label">${l}</div><div class="k-wert">${w}</div><div class="k-sub">${s}</div></div>`)
      .join('');

    renderTicketvergleich();

    const maxKat = Math.max(1, ...bil.nachKategorie.map((k) => k.wert));
    $('#b-kategorien').innerHTML =
      bil.nachKategorie
        .map(
          (k) => `<div class="bar-row">
          <span class="bar-label"><span aria-hidden="true">${k.icon}</span><span>${esc(k.name)}</span></span>
          <span class="bar-track"><span class="bar-fill" style="display:block;width:${(k.wert / maxKat) * 100}%;background:var(--kat-${k.id})"></span></span>
          <span class="bar-wert">${fmt0(k.wert)}<small>${k.anzahl} ×</small></span></div>`,
        )
        .join('') || '<p class="muted">Noch keine Fahrten.</p>';

    $('#b-strecken').innerHTML =
      bil.nachStrecke
        .slice(0, 8)
        .map(
          (s) => `<li><span class="kat-dot" style="background:var(--kat-${s.kat})" aria-hidden="true"></span>
          <span class="t-name"><strong>${esc(s.name)}</strong><span>${kat(s.kat).name} · ${mz(s.anzahl, 'Fahrt', 'Fahrten')}</span></span>
          <span class="t-wert">${fmt(s.wert)}</span></li>`,
        )
        .join('') || '<li class="muted">Noch keine Fahrten.</li>';

    renderVerlauf(bil);
  }

  function renderTicketvergleich() {
    const v = KT.vergleicheTickets(stand.fahrten, stand.einstellungen, TARIFE, KT.heute());
    const box = $('#b-tickets');
    if (!v) {
      box.innerHTML = '<p class="muted">Sobald du Fahrten erfasst, siehst du hier, welches KlimaTicket dafür am günstigsten ist.</p>';
      return;
    }
    const max = Math.max(1, ...v.zeilen.map((x) => x.gesamt));
    const beste = v.zeilen.find((x) => !x.teil);
    box.innerHTML = `<p class="hint">${v.hochgerechnet ? 'Deine bisherigen Fahrten, auf die ganze Gültigkeit hochgerechnet:' : 'Auf Basis der bisher erfassten Fahrten (Hochrechnung ab zwei Wochen Laufzeit):'}</p>
      <div class="legende"><span><i class="tv-preis"></i>Ticketpreis</span><span><i class="tv-offen"></i>Einzeltickets zusätzlich</span></div>
      <ul class="ticket-vgl">${v.zeilen
        .map(
          (x) => `<li>
          <span><strong>${esc(x.name)}</strong> ${x.meins ? '<span class="badge">deines</span>' : ''} ${x === beste ? '<span class="badge gut">✓ am günstigsten</span>' : ''}</span>
          <span class="tv-wert">${fmt0(x.gesamt)}</span>
          <span class="tv-bar" aria-hidden="true">${x.preis ? `<span class="tv-preis" style="width:${(x.preis / max) * 100}%"></span>` : ''}${x.offen ? `<span class="tv-offen" style="width:${(x.offen / max) * 100}%"></span>` : ''}</span>
          <span class="tv-sub">${[x.preis ? `Ticket ${fmt(x.preis)}` : '', x.offen ? `Einzeltickets ${fmt(x.offen)}` : ''].filter(Boolean).join(' + ') || '0 €'}${x.teil ? ' · gilt nur in einem Teilgebiet – prüfe, ob deine Fahrten dort liegen' : ''}</span></li>`,
        )
        .join('')}</ul>`;
  }

  function schoeneSchritte(max) {
    const roh = max / 4;
    const p = Math.pow(10, Math.floor(Math.log10(roh)));
    const f = roh / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  function renderVerlauf(bil) {
    const box = $('#b-verlauf');
    const tip = $('#chart-tooltip');
    if (!bil.verlauf.length) {
      box.innerHTML = '<div class="leer">Sobald du Fahrten erfasst, siehst du hier, wann sich das Ticket rentiert.</div>';
      return;
    }
    const { zeitraum } = stand.einstellungen;
    const startS = zeitraum.von || bil.verlauf[0].datum;
    let endeS = zeitraum.bis && zeitraum.bis < KT.heute() ? zeitraum.bis : KT.heute();
    if (KT.tageInkl(startS, endeS) < 15) endeS = KT.plusTage(startS, 14);
    const t0 = alsDatum(startS).getTime();
    const t1 = alsDatum(endeS).getTime();

    // In echten Pixeln zeichnen, damit die Schrift am Handy nicht mitschrumpft
    const W = Math.max(280, Math.round(box.clientWidth || 600));
    const H = W < 500 ? 210 : 250;
    const L = 46, R = 8, T = 20, B = 26;
    const yMax0 = Math.max(bil.kosten, bil.wert, 1) * 1.08;
    const schritt = schoeneSchritte(yMax0);
    const yMax = Math.ceil(yMax0 / schritt) * schritt;
    const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
    const y = (v) => T + (1 - v / yMax) * (H - T - B);

    let grid = '';
    for (let v = 0; v <= yMax + 0.001; v += schritt) {
      grid += `<line class="gitter" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="achse" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v.toLocaleString('de-AT')}</text>`;
    }
    // Höchstens sechs Beschriftungen: Monatsanfänge, bei kurzer Laufzeit einzelne Tage
    const marken = [];
    const d = alsDatum(startS);
    if (t1 - t0 < 62 * 86400000) {
      const weite = Math.ceil(KT.tageInkl(startS, endeS) / 5);
      for (; d.getTime() <= t1; d.setDate(d.getDate() + weite)) marken.push([d.getTime(), d.toLocaleDateString('de-AT', { day: 'numeric', month: 'numeric' })]);
    } else {
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) marken.push([d.getTime(), d.toLocaleDateString('de-AT', { month: 'short' })]);
    }
    const jede = Math.max(1, Math.ceil(marken.length / 6));
    const xLabels = marken
      .filter((_, i) => i % jede === 0)
      .map(([t, s]) => `<text class="achse" x="${Math.min(x(t), W - R - 12)}" y="${H - 8}" text-anchor="middle">${s}</text>`)
      .join('');

    // Treppenlinie: Wert springt am Fahrtag
    let pfad = `M${x(t0)},${y(0)}`;
    let vorher = 0;
    for (const p of bil.verlauf) {
      const px = x(alsDatum(p.datum).getTime());
      pfad += ` L${px},${y(vorher)} L${px},${y(p.summe)}`;
      vorher = p.summe;
    }
    const xEnde = x(alsDatum(endeS < KT.heute() ? endeS : KT.heute()).getTime());
    pfad += ` L${xEnde},${y(vorher)}`;
    const ziel =
      bil.kosten > 0
        ? `<line class="ziel" x1="${L}" x2="${W - R}" y1="${y(bil.kosten)}" y2="${y(bil.kosten)}"/><text class="ziel-text" x="${L + 6}" y="${y(bil.kosten) - 6}">Ticketpreis ${fmt0(bil.kosten)}</text>`
        : '';

    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gesammelter Wert über die Zeit: ${fmt(bil.wert)} von ${fmt(bil.kosten)}">
      ${grid}${xLabels}
      <path class="flaeche" d="${pfad} L${xEnde},${y(0)} Z"/><path class="linie" d="${pfad}"/>
      ${ziel}<circle class="punkt" cx="${xEnde}" cy="${y(vorher)}" r="4"/>
      <line class="cross" id="v-cross" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/>
      <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="v-hit"/></svg>`;

    const svg = $('svg', box);
    const cross = $('#v-cross', box);
    const zeigeTip = (e) => {
      const r = svg.getBoundingClientRect();
      const vx = Math.min(xEnde, ((e.clientX - r.left) / r.width) * W);
      const tagS = KT.heute(new Date(t0 + ((vx - L) / (W - L - R)) * (t1 - t0) + 43200000));
      let summe = 0;
      for (const p of bil.verlauf) if (p.datum <= tagS) summe = p.summe;
      cross.setAttribute('x1', vx);
      cross.setAttribute('x2', vx);
      cross.setAttribute('visibility', 'visible');
      tip.innerHTML = `<strong>${datumLang(tagS)}</strong><br>${fmt(summe)} gesammelt${bil.kosten > 0 ? `<br>${summe >= bil.kosten ? '✓ ' + fmtSigned(KT.runde(summe - bil.kosten)) : 'noch ' + fmt(bil.kosten - summe)}` : ''}`;
      tip.hidden = false;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 12)) + 'px';
      tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + 'px';
    };
    const hit = $('#v-hit', box);
    hit.addEventListener('pointermove', zeigeTip);
    hit.addEventListener('pointerdown', zeigeTip);
    hit.addEventListener('pointerleave', () => {
      tip.hidden = true;
      cross.setAttribute('visibility', 'hidden');
    });
  }
  window.addEventListener('scroll', () => ($('#chart-tooltip').hidden = true), { passive: true });
  let groesseTimer;
  window.addEventListener('resize', () => {
    clearTimeout(groesseTimer);
    groesseTimer = setTimeout(() => aktuelleAnsicht === 'bilanz' && renderVerlauf(aktuelleBilanz()), 150);
  });

  // ---------- Einstellungen ----------

  function renderEinstellungen() {
    const e = stand.einstellungen;
    const gruppen = [...new Set(TARIFE.map((t) => t.gruppe))];
    $('#s-tarif').innerHTML =
      gruppen.map((g) => `<optgroup label="${esc(g)}">${TARIFE.filter((t) => t.gruppe === g).map((t) => `<option value="${t.id}">${esc(t.name)} – ${fmt(t.preis)}</option>`).join('')}</optgroup>`).join('') +
      '<option value="eigen">Anderes Ticket</option>';
    $('#s-tarif').value = e.tarif;
    $('#s-gebiet').innerHTML = GEBIETE.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    $('#s-gebiet').value = e.gebiet;
    $('#s-gebiet-zeile').hidden = e.tarif !== 'eigen';
    $('#s-preis').value = preisText(e.preis);
    $('#s-von').value = e.zeitraum.von;
    $('#s-bis').value = e.zeitraum.bis;
    $('#s-theme').value = e.theme;
    preisHinweis();
    renderStreckenListe();
  }

  function preisHinweis() {
    const t = meinTarif();
    const e = stand.einstellungen;
    $('#s-preis-hint').textContent =
      t && t.preis !== e.preis
        ? `Listenpreis wäre ${fmt(t.preis)}. Gerechnet wird mit deinem Preis.`
        : 'Zahlt der Arbeitgeber mit oder hast du einen Rabatt? Dann hier deinen Anteil eintragen.';
  }

  function ticketGeaendert() {
    stand.einstellungen.eingerichtet = true;
    speichern();
    renderEinstellungen();
    renderHeader();
  }
  $('#s-tarif').addEventListener('change', (ev) => {
    const e = stand.einstellungen;
    e.tarif = ev.target.value;
    if (meinTarif()) e.preis = meinTarif().preis;
    ticketGeaendert();
  });
  $('#s-gebiet').addEventListener('change', (ev) => {
    stand.einstellungen.gebiet = ev.target.value;
    ticketGeaendert();
  });
  $('#s-preis').addEventListener('change', (ev) => {
    const p = KT.zahl(ev.target.value, 0, 10000);
    if (p === null) toast('Bitte einen gültigen Preis eingeben (z. B. 625,60).');
    else stand.einstellungen.preis = KT.runde(p);
    ticketGeaendert();
  });
  $('#s-von').addEventListener('change', (ev) => {
    const z = stand.einstellungen.zeitraum;
    z.von = KT.istDatum(ev.target.value) ? ev.target.value : '';
    if (z.von) z.bis = KT.jahresEnde(z.von);
    ticketGeaendert();
  });
  $('#s-bis').addEventListener('change', (ev) => {
    const z = stand.einstellungen.zeitraum;
    const neu = KT.istDatum(ev.target.value) ? ev.target.value : '';
    if (neu && z.von && neu < z.von) toast('„Bis“ liegt vor „Gültig ab“ – nicht übernommen.');
    else z.bis = neu;
    ticketGeaendert();
  });

  const wendeThemeAn = () => (document.documentElement.dataset.theme = stand.einstellungen.theme);
  $('#s-theme').addEventListener('change', (e) => {
    stand.einstellungen.theme = e.target.value;
    wendeThemeAn();
    speichern();
  });

  function renderStreckenListe() {
    const f = $('#s-filter').value;
    const liste = f.trim() ? KT.sucheStrecken(stand.strecken, KATEGORIEN, GEBIETE, f) : [...stand.strecken].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    $('#s-strecken').innerHTML = liste
      .map(
        (s) => `<li><button type="button" data-strecke-edit="${esc(s.id)}">
          <span aria-hidden="true">${kat(s.kat).icon}</span>
          <span class="o-name"><strong>${esc(s.name)}</strong><span>${mz(s.tickets.length, 'Ticket', 'Tickets')} · ${abPreis(s)} · ${esc(gebietName(s.gebiet))}</span></span>
          ${s.eigen ? '<span class="badge">eigen</span>' : s.bearbeitet ? '<span class="badge">angepasst</span>' : ''}</button></li>`,
      )
      .join('');
  }
  $('#s-filter').addEventListener('input', renderStreckenListe);
  $('#s-strecken').addEventListener('click', (e) => {
    const b = e.target.closest('[data-strecke-edit]');
    if (b) oeffneDialog(stand.strecken.find((s) => s.id === b.dataset.streckeEdit));
  });
  $('#s-neu').addEventListener('click', () => oeffneDialog(null));

  // ---------- Strecken-Dialog ----------

  const dialog = $('#strecke-dialog');
  let dialogZiel = null;
  let dialogFertig = null;

  const ticketZeile = (t) => `<div class="o-ticket-row" data-tid="${esc(t.id)}">
      <input type="text" value="${esc(t.name)}" maxlength="80" placeholder="z. B. Einzelticket" aria-label="Ticketname">
      <input type="text" inputmode="decimal" value="${t.preis ? preisText(t.preis) : ''}" placeholder="0,00" aria-label="Preis">
      <button type="button" class="icon-btn" data-ticket-weg aria-label="Ticket entfernen">✕</button></div>`;

  function oeffneDialog(s, name = '', fertig = null) {
    dialogZiel = s || null;
    dialogFertig = fertig;
    $('#d-titel').textContent = s ? 'Strecke bearbeiten' : 'Neue Strecke';
    $('#d-name').value = s ? s.name : name;
    $('#d-gebiet').innerHTML = GEBIETE.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    const gilt = KT.geltung(stand.einstellungen, TARIFE)[0];
    $('#d-gebiet').value = s ? s.gebiet : gilt === 'alle' ? 'tirol' : gilt;
    $('#d-kat').innerHTML = KATEGORIEN.map((k) => `<option value="${k.id}">${k.icon} ${esc(k.name)}</option>`).join('');
    $('#d-kat').value = s ? s.kat : katFilter || 'regional';
    $('#d-hinweis').value = s ? s.hinweis : '';
    $('#d-tickets').innerHTML = (s ? s.tickets : [{ id: 'einzel', name: 'Einzelticket', preis: 0 }]).map(ticketZeile).join('');
    $('#d-loeschen').hidden = !s;
    dialog.showModal();
    if (!s && name) $('#d-tickets input[inputmode]').focus();
  }
  $('#d-ticket-neu').addEventListener('click', () => {
    $('#d-tickets').insertAdjacentHTML('beforeend', ticketZeile({ id: neueId('t-'), name: '', preis: 0 }));
    $('#d-tickets .o-ticket-row:last-child input').focus();
  });
  $('#d-tickets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ticket-weg]');
    if (!b) return;
    if ($$('#d-tickets .o-ticket-row').length <= 1) return toast('Eine Strecke braucht mindestens ein Ticket.');
    b.closest('.o-ticket-row').remove();
  });
  $$('[data-close]', dialog).forEach((b) => b.addEventListener('click', () => dialog.close()));

  $('#strecke-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#d-name').value.trim();
    if (!name) return;
    const tickets = [];
    for (const zeile of $$('#d-tickets .o-ticket-row')) {
      const [n, p] = $$('input', zeile);
      if (!n.value.trim()) continue;
      const preis = p.value.trim() ? KT.zahl(p.value, 0, 10000) : 0;
      if (preis === null) return p.focus();
      tickets.push({ id: zeile.dataset.tid, name: n.value.trim(), preis: KT.runde(preis) });
    }
    if (!tickets.length) return $('#d-tickets input').focus();
    const werte = { name, kat: $('#d-kat').value, gebiet: $('#d-gebiet').value, tickets, hinweis: $('#d-hinweis').value.trim() };
    let s = dialogZiel;
    if (s) {
      Object.assign(s, werte);
      if (!s.eigen) s.bearbeitet = true;
    } else {
      s = { id: neueId('eigen-'), ...werte, eigen: true };
      stand.strecken.push(s);
    }
    speichern();
    dialog.close();
    renderStreckenListe();
    if (dialogFertig) dialogFertig(s);
    else toast('Strecke gespeichert');
  });

  $('#d-loeschen').addEventListener('click', async () => {
    const s = dialogZiel;
    dialog.close();
    if (!s || !(await frage('Strecke löschen?', `„${s.name}“ wird aus der Liste entfernt. Erfasste Fahrten bleiben erhalten.`, 'Löschen'))) return;
    stand.strecken = stand.strecken.filter((x) => x.id !== s.id);
    if (form.strecke === s) formSchliessen();
    speichern();
    renderStreckenListe();
    nachAenderung();
    toast('Strecke gelöscht');
  });

  // ---------- Backup & Zurücksetzen ----------

  $('#s-export').addEventListener('click', async () => {
    const json = JSON.stringify({ app: 'klimaticketbilanz', exportiert: new Date().toISOString(), ...stand }, null, 2);
    const name = `klimaticketbilanz-${KT.heute()}.json`;
    const datei = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      try {
        await navigator.share({ files: [datei], title: 'Klimaticket-Bilanz-Backup' });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(datei);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $('#s-import').addEventListener('click', () => $('#s-import-datei').click());
  $('#s-import-datei').addEventListener('change', async (e) => {
    const datei = e.target.files && e.target.files[0];
    if (!datei) return;
    let roh = null;
    try {
      if (datei.size <= 10 * 1024 * 1024) roh = JSON.parse(await datei.text());
    } catch {
      roh = null;
    }
    e.target.value = '';
    if (!roh || roh.app !== 'klimaticketbilanz' || !Array.isArray(roh.fahrten)) return toast('Das ist kein Backup dieser App.');
    const neu = KT.pruefeStand(roh, vorgabe(), D);
    KT.aktualisiereVorlage(neu, STRECKEN, VORLAGE_VERSION);
    const weg = roh.fahrten.length - neu.fahrten.length;
    const ok = await frage(
      'Backup importieren?',
      `${mz(neu.fahrten.length, 'Fahrt ersetzt', 'Fahrten ersetzen')} den aktuellen Stand (${mz(stand.fahrten.length, 'Fahrt', 'Fahrten')}).${weg ? ` ${mz(weg, 'ungültiger Eintrag wird', 'ungültige Einträge werden')} ausgelassen.` : ''}`,
      'Importieren',
    );
    if (!ok) return;
    stand = neu;
    if (!speichern()) return;
    allesNeu();
    toast('Backup importiert');
  });

  $('#s-vorlage-reset').addEventListener('click', async () => {
    if (!(await frage('Vorlage wiederherstellen?', 'Mitgelieferte Strecken und Preise werden zurückgesetzt. Eigene Strecken und alle Fahrten bleiben.', 'Wiederherstellen'))) return;
    stand.strecken = [...kopie(STRECKEN), ...stand.strecken.filter((s) => s.eigen)];
    stand.vorlage = VORLAGE_VERSION;
    speichern();
    allesNeu();
    toast('Vorlage wiederhergestellt');
  });
  $('#s-alles-reset').addEventListener('click', async () => {
    if (!(await frage('Alle Daten löschen?', 'Alle Fahrten, eigenen Strecken und Einstellungen werden gelöscht. Vorher ein Backup exportieren!', 'Alles löschen'))) return;
    stand = neuerStand();
    speichern();
    allesNeu();
    toast('Alle Daten gelöscht');
  });

  // ---------- Installation & Offline ----------

  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('#s-install').hidden = false;
  });
  $('#s-install').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    $('#s-install').hidden = true;
  });
  // iPhone/iPad: Safari kennt kein „Installieren“-Ereignis, dort über Teilen → Zum Home-Bildschirm
  const istIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) {
    $('#s-install-hint').textContent = 'Die App ist installiert und läuft auch offline.';
  } else if (istIOS) {
    $('#s-install-hint').innerHTML = 'Am iPhone in <strong>Safari</strong>: auf das Teilen-Symbol tippen → <strong>„Zum Home-Bildschirm“</strong> → Hinzufügen. Danach läuft die App auch offline.';
  }
  window.addEventListener('appinstalled', () => {
    $('#s-install').hidden = true;
    $('#s-install-hint').textContent = 'Die App ist installiert.';
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  // Andere Tabs mit derselben App: Stand übernehmen statt überschreiben
  window.addEventListener('storage', (e) => {
    if (e.key !== SPEICHER && e.key !== null) return;
    stand = laden();
    allesNeu();
  });

  function allesNeu() {
    formSchliessen();
    wendeThemeAn();
    renderHeader();
    zeige(aktuelleAnsicht);
  }

  // ---------- Start ----------

  renderWochentage();
  wendeThemeAn();
  datumHinweis();
  renderHeader();
  renderErfassen();
})();
