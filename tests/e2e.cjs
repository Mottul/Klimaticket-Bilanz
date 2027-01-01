// Rauchtest im echten Browser: node tests/e2e.cjs [screenshot-ordner]
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const OUT = process.argv[2] || null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function server() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const datei = path.join(ROOT, p === '/' ? 'index.html' : p);
      if (!datei.startsWith(ROOT) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(datei)] || 'application/octet-stream' });
      fs.createReadStream(datei).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const srv = await server();
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'de-AT', timezoneId: 'Europe/Vienna', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  // Mittwoch, 31. März 2027 – kurz nach der Zeitumstellung
  await page.clock.setFixedTime(new Date('2027-03-31T09:00:00+02:00'));
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  page.on('console', (m) => m.type() === 'error' && fehler.push(m.text()));
  const shot = async (name) => OUT && page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
  const nav = (v) => page.click(`.nav-btn[data-view="${v}"]`);
  const stand = () => page.evaluate(() => JSON.parse(localStorage.getItem('klimaticketbilanz-v1')));
  const text = (s) => page.textContent(s);

  // Start: Tirol voreingestellt
  await page.goto(url);
  assert.equal(await page.inputValue('#f-datum'), '2027-03-31');
  assert.match(await text('#header-saldo'), /625,60/);
  assert.match(await text('#einrichten'), /KlimaTicket Tirol/);
  await shot('01-start');

  // Ticket einrichten: gültig ab 1. Jänner → Ende automatisch
  await page.click('#einrichten [data-view="einstellungen"]');
  assert.ok(await page.isHidden('#s-gebiet-zeile'));
  await page.fill('#s-von', '2027-01-01');
  await page.dispatchEvent('#s-von', 'change');
  assert.equal(await page.inputValue('#s-bis'), '2027-12-31');
  await nav('erfassen');
  assert.ok(await page.isHidden('#einrichten'));

  // Vorlage: hin & retour voreingestellt, Tageskarte zählt einmal
  await page.fill('#f-suche', 'innsbruck stadt');
  await shot('02-suche');
  await page.click('[data-strecke="innsbruck-stadt"]');
  assert.match(await text('#f-summe'), /6,60/);
  await page.click('[data-ticket="tag"]');
  assert.match(await text('#f-summe'), /7,30/);
  await page.click('[data-ticket="einzel"]');
  await shot('03-formular');
  await page.click('#f-speichern');
  assert.match(await text('#toast'), /6,60/);

  // Schnellwahl und Rückgängig
  await page.click('[data-schnell="0"]');
  assert.equal((await stand()).fahrten.length, 2);
  await page.click('#toast-undo');
  assert.equal((await stand()).fahrten.length, 1);

  // Neue Strecke als Serie: Mo–Fr, 1. bis 31. März = 23 Tage
  await page.fill('#f-suche', 'Hall – Büro');
  await page.click('[data-neu]');
  await page.locator('#d-tickets input').nth(1).fill('3,10');
  await page.click('#strecke-form [type="submit"]');
  await page.fill('#f-datum', '2027-03-01');
  await page.dispatchEvent('#f-datum', 'change');
  await page.check('#f-serie');
  assert.equal(await page.inputValue('#f-serie-bis'), '2027-03-31');
  assert.match(await text('#f-speichern'), /23 Tage/);
  await shot('04-serie');
  await page.click('#f-speichern');
  let s = await stand();
  assert.equal(s.fahrten.length, 24);
  assert.equal(s.strecken.find((x) => x.name === 'Hall – Büro').gebiet, 'tirol');

  // Fahrt ohne hinterlegten Preis: erst nach Eingabe speicherbar; Tirol-Ticket deckt sie nicht ab
  await page.fill('#f-suche', 'salzburg innsbruck');
  await page.click('[data-strecke="innsbruck-salzburg"]');
  assert.ok(await page.isDisabled('#f-speichern'));
  assert.ok(await page.isVisible('#f-gebiet-warnung'));
  await page.fill('#f-preis', '50');
  await page.click('#f-speichern');
  assert.match(await text('#toast'), /gilt dort nicht/);
  assert.equal((await stand()).strecken.find((x) => x.id === 'innsbruck-salzburg').tickets[0].preis, 50);

  // Bilanz: 6,60 + 23 × 6,20 = 149,20; Salzburg nicht enthalten
  await nav('bilanz');
  assert.match(await text('#b-wert'), /149,20/);
  assert.match(await text('#b-saldo'), /476,40/);
  assert.match(await text('#b-fremd'), /2 Fahrten.*100,00/);
  assert.match(await text('#b-prognose'), /nicht rentieren|rentiert es sich/);
  assert.match(await text('.ticket-vgl li:has(.badge.gut)'), /Ohne KlimaTicket/);
  assert.equal(await page.locator('.ticket-vgl li').count(), 4); // ohne, Tirol, Regionen, Ö
  await page.locator('#v-hit').scrollIntoViewIfNeeded();
  await page.hover('#v-hit', { position: { x: 150, y: 40 } });
  assert.ok(await page.isVisible('#chart-tooltip'));
  await page.mouse.move(0, 0);
  await shot('05-bilanz');

  // Österreich-Ticket deckt alles ab
  await nav('einstellungen');
  await page.selectOption('#s-tarif', 'oe-classic-27');
  assert.equal(await page.inputValue('#s-preis'), '1428');
  await nav('bilanz');
  assert.match(await text('#b-wert'), /249,20/);
  assert.ok(await page.isHidden('#b-fremd'));

  // Eigener Anteil → rentiert
  await nav('einstellungen');
  await page.fill('#s-preis', '200');
  await page.dispatchEvent('#s-preis', 'change');
  assert.match(await text('#s-preis-hint'), /1\.428,00/);
  await shot('06-einstellungen');
  await nav('bilanz');
  assert.match(await text('#b-status'), /Hat sich rentiert/);

  // Bearbeiten, ohne dass die Serie auseinanderfällt
  await nav('fahrten');
  await page.locator('#fahrten-gruppen .besuch-item', { hasText: 'Hall' }).first().locator('[data-edit]').click();
  assert.ok(await page.isHidden('#f-serie-box'));
  await page.click('#f-stepper [data-step="-1"]');
  await page.click('#f-speichern');
  s = await stand();
  assert.equal(s.fahrten.filter((f) => f.anzahl === 1 && f.serie).length, 1);
  await shot('07-fahrten');

  // Ganze Serie löschen und zurückholen
  await page.locator('#fahrten-gruppen .besuch-item', { hasText: 'Hall' }).first().locator('[data-del]').click();
  assert.match(await text('#confirm-text'), /23 Tagen/);
  await shot('08-loeschen');
  await page.click('#confirm-alle');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('klimaticketbilanz-v1')).fahrten.length === 2);
  await page.click('#toast-undo');
  assert.equal((await stand()).fahrten.length, 25);

  // Backup: Export und Import ergeben denselben Stand
  await nav('einstellungen');
  const vorher = await stand();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#s-export')]);
  const datei = await dl.path();
  await page.click('#s-alles-reset');
  await page.click('#confirm-ja');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('klimaticketbilanz-v1')).fahrten.length === 0);
  await page.setInputFiles('#s-import-datei', { name: 'b.json', mimeType: 'application/json', buffer: fs.readFileSync(datei) });
  await page.click('#confirm-ja');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('klimaticketbilanz-v1')).fahrten.length > 0);
  assert.deepEqual(await stand(), vorher);
  await page.setInputFiles('#s-import-datei', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"freizeitbilanz"}') });
  await page.waitForFunction(() => /kein Backup/.test(document.querySelector('#toast').textContent));

  // Dunkel, schmales Handy: nirgends horizontal scrollen
  await page.emulateMedia({ colorScheme: 'dark' });
  await nav('bilanz');
  await shot('09-bilanz-dunkel');
  await page.setViewportSize({ width: 320, height: 640 });
  for (const v of ['erfassen', 'bilanz', 'fahrten', 'einstellungen']) {
    await nav(v);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'horizontal scrollbar in ' + v);
  }

  // Startet offline
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await ctx.setOffline(true);
  await page.reload();
  assert.equal(await text('.brand span'), 'Klimaticket-Bilanz');
  assert.match(await text('#zuletzt-list'), /Hall/);
  await ctx.setOffline(false);

  // Service Worker: räumt beim Aktivieren nur eigene alte Caches weg, nicht die anderer Apps der Domain
  const swCtx = await browser.newContext();
  const swSeite = await swCtx.newPage();
  await swSeite.goto(url + 'manifest.json'); // gleiche Herkunft, aber noch ohne Service Worker
  await swSeite.evaluate(async () => {
    await caches.open('andere-app-v1');
    await caches.open('klimaticketbilanz-v0');
  });
  await swSeite.goto(url);
  await swSeite.waitForFunction(async () => (await navigator.serviceWorker.ready).active.state === 'activated');
  const cacheNamen = await swSeite.evaluate(() => caches.keys());
  assert.ok(cacheNamen.includes('andere-app-v1'), 'Cache einer anderen App wurde gelöscht');
  assert.ok(!cacheNamen.includes('klimaticketbilanz-v0'), 'eigener alter Cache blieb liegen');
  await swCtx.close();

  assert.deepEqual(fehler, []);
  await browser.close();
  srv.close();
  console.log('E2E ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
