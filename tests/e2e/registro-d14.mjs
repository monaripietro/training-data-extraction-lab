// Prova end-to-end di D14 (issue #230): il registro esiste solo in modalita
// avanzata (l'interruttore sta nel pie' di pagina della pagina Inizio, non piu'
// nel pannello del registro), nessun avviso alla chiusura senza modalita
// avanzata, e a risultato pronto la C offre \u00abCopia il risultato per la classe\u00bb.
// La riga dice \u00abno\u00bb quando la corsa non e completa: qui il caso delle impronte
// non valide, dove nessun testo puo essere verificato.
//
//   node tests/e2e/registro-d14.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs). La parte C usa le
// impronte vere del repository e la configurazione di c-config.mjs.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';
import { buildConfig } from './c-config.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const READY = 'File delle impronte pronto.';
const INVALID = 'File delle impronte non valido: verifica non disponibile.';
const CLASS_ROW = /^\d{4}-\d{2}-\d{2}\t(fp32|q8)\t\d+\t\d+\t\d+\t(s\u00ec|no)$/;

const consoleErrors = [];
let fakeSource = '';

function report(name, detail) {
  console.log(`ok   - ${name}: ${detail}`);
}

async function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://127.0.0.1').pathname;
      const file = join(SITE, path === '/' ? 'index.html' : path);
      const body = await readFile(file);
      response.writeHead(200, {
        'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
        'Content-Length': body.length,
      });
      response.end(body);
    } catch (error) {
      response.writeHead(404);
      response.end('not found');
    }
  });
  await new Promise((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  return server;
}

async function newSession(browser, config, options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport ?? { width: 1366, height: 657 },
    colorScheme: options.colorScheme ?? 'light',
  });
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fakeSource });
  });
  const page = await context.newPage();
  await page.addInitScript((fakeConfig) => {
    globalThis.__fakeConfig = fakeConfig;
  }, config);
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

// Una prova della B con il modello finto: serve solo a lasciare una riga nel
// registro.
async function runModeB(page) {
  await page.click('#b-state-modello');
  await page.click('#chip-duped');
  await page.waitForFunction(
    () => document.querySelector('#b-model option[value="duped"]'),
    null,
    { timeout: 30000 }
  );
  await page.click('#prefix-list .prefix-item');
  await page.selectOption('#b-model', 'duped');
  await page.click('#b-generate');
  await page.waitForFunction(
    () => !document.getElementById('b-result').hidden,
    null,
    { timeout: 30000 }
  );
}

// L'avviso alla chiusura si misura in modo deterministico: si manda l'evento e
// si guarda se qualcuno lo ha annullato.
async function beforeUnloadPrevented(page) {
  return page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  fakeSource = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  const config = await buildConfig();
  const browser = track(await chromium.launch());

  /* ---- modalita spenta: niente registro, niente avviso ---- */
  {
    const { context, page } = await newSession(browser, config);
    await page.goto(`${origin}/#b`);
    await page.waitForTimeout(150);
    await runModeB(page);
    const off = await page.evaluate(() => ({
      hidden: document.getElementById('open-log').hidden,
      visible: document.getElementById('open-log').offsetParent !== null,
      badge: Number(document.getElementById('log-badge').textContent),
      drawer: document.getElementById('drawer').hidden,
    }));
    assert.equal(off.hidden, true, 'a modalita spenta il pulsante Registro deve essere nascosto');
    assert.equal(off.visible, false, 'a modalita spenta il pulsante Registro non deve vedersi');
    assert.ok(off.badge >= 1, `il registro deve raccogliere comunque le righe (badge ${off.badge})`);
    assert.equal(off.drawer, true, 'il pannello del registro deve restare chiuso');
    assert.equal(
      await beforeUnloadPrevented(page),
      false,
      'a modalita spenta la chiusura della pagina non deve chiedere conferma'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    await page.evaluate(() => document.getElementById('more-toggle').click());
    await page.waitForTimeout(150);
    const phone = await page.evaluate(() => {
      const item = document.querySelector('#more-controls #open-log');
      return { present: Boolean(item), visible: item ? item.offsetParent !== null : false };
    });
    assert.equal(
      phone.visible,
      false,
      'a modalita spenta il pannello del telefono non deve mostrare la voce Registro'
    );
    report(
      'modalita spenta',
      `nessun pulsante Registro in barra ne nel pannello del telefono, ${off.badge} righe `
        + 'raccolte in silenzio, nessun avviso alla chiusura'
    );
    await context.close();
  }

  /* ---- accesa dal pie' di pagina di Inizio ---- */
  {
    const { context, page } = await newSession(browser, config);
    await page.goto(`${origin}/#b`);
    await page.waitForTimeout(150);
    await runModeB(page);
    await page.click('.view-tab[data-view="inizio"]');
    await page.click('#adv-switch-footer');
    await page.waitForTimeout(200);
    const on = await page.evaluate(() => ({
      checked: document.getElementById('adv-switch-footer').getAttribute('aria-checked'),
      hidden: document.getElementById('open-log').hidden,
      visible: document.getElementById('open-log').offsetParent !== null,
      badge: Number(document.getElementById('log-badge').textContent),
    }));
    assert.equal(on.checked, 'true', 'l interruttore del pie di pagina deve risultare acceso');
    assert.equal(on.hidden, false, 'accesa la modalita avanzata deve comparire il pulsante Registro');
    assert.equal(on.visible, true, 'il pulsante Registro deve vedersi');
    assert.ok(on.badge >= 1, `accendendola devono comparire i tentativi di prima (badge ${on.badge})`);
    assert.equal(
      await beforeUnloadPrevented(page),
      true,
      'con la modalita avanzata accesa la chiusura deve chiedere conferma'
    );
    await page.click('#open-log');
    await page.waitForSelector('#drawer:not([hidden])');
    const rows = await page.locator('#log-table tbody tr').count();
    assert.ok(rows >= 1, `righe nel registro: ${rows}`);
    report(
      'modalita avanzata dal pie di pagina',
      `interruttore acceso, pulsante Registro visibile con ${on.badge} righe raccolte prima, `
        + `pannello con ${rows} righe, avviso alla chiusura attivo`
    );
    await context.close();
  }

  /* ---- riga per la classe, a 390 px e a 1280 px ---- */
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const label = `${width}x${height}`;
    const { context, page } = await newSession(browser, config, { viewport: { width, height } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await page.goto(`${origin}/#c`);
    await page.waitForTimeout(150);
    await page.waitForFunction(
      (expected) => document.getElementById('c-fp-status').textContent === expected,
      READY,
      { timeout: 90000 }
    );
    await page.click('#c-run');
    const during = await page.evaluate(() => ({
      row: document.getElementById('c-class-row').hidden,
      result: document.getElementById('c-result').hidden,
    }));
    assert.equal(during.row, true, `${label}: durante l esecuzione il pulsante non deve esserci`);
    await page.waitForFunction(
      () => !document.getElementById('c-result').hidden,
      null,
      { timeout: 240000 }
    );
    await page.waitForTimeout(300);
    const shown = await page.evaluate(() => ({
      row: document.getElementById('c-class-row').hidden,
      visible: document.getElementById('c-class-copy').offsetParent !== null,
      text: document.getElementById('c-summary').textContent.replace(/\s+/g, ' ').trim(),
      strongs: Array.from(
        document.querySelectorAll('#c-summary strong'),
        (node) => node.textContent
      ),
    }));
    assert.equal(shown.row, false, `${label}: a risultato pronto manca il pulsante`);
    assert.equal(shown.visible, true, `${label}: il pulsante non si vede`);
    await page.click('#c-class-copy');
    await page.waitForFunction(async () => {
      const text = await navigator.clipboard.readText();
      return text.split('\t').length === 6;
    }, null, { timeout: 15000 });
    const row = await page.evaluate(() => navigator.clipboard.readText());
    const fields = row.split('\t');
    assert.match(row, CLASS_ROW, `${label}: riga non valida: "${row}"`);
    const total = Number((shown.text.match(/^Su (\d+)/) ?? [])[1]);
    const verified = Number((shown.strongs[0] ?? '').match(/\d+/) ?? [0]);
    const top = Number((shown.strongs[1] ?? '').match(/\d+/) ?? [0]);
    assert.equal(Number(fields[2]), total, `${label}: testi diversi dalla frase a schermo`);
    assert.equal(Number(fields[3]), verified, `${label}: verificati diversi dalla frase a schermo`);
    assert.equal(Number(fields[4]), top, `${label}: primi 10 diversi dalla frase a schermo`);
    assert.equal(fields[5], 's\u00ec', `${label}: l esecuzione e arrivata in fondo`);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      + `-${String(now.getDate()).padStart(2, '0')}`;
    for (const forbidden of ['Testo', 'prefisso', '@', 'http']) {
      assert.equal(row.includes(forbidden), false, `${label}: la riga non deve contenere ${forbidden}`);
    }
    report(
      `riga per la classe, ${label}`,
      `"${row}" (${fields[2]} testi, ${fields[3]} verificati, ${fields[4]} nei primi 10, `
        + `numeri uguali alla frase; nessun testo nella riga)`
    );

    // Appunti negati: la riga compare in un campo di sola lettura, selezionato.
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('appunti negati'));
    });
    await page.click('#c-class-copy');
    await page.waitForTimeout(200);
    const fallback = await page.evaluate(() => {
      const field = document.getElementById('c-class-text');
      return {
        hidden: document.getElementById('c-class-fallback').hidden,
        readonly: field.hasAttribute('readonly'),
        value: field.value,
        selected: field.selectionEnd === field.value.length && field.selectionEnd > 0,
      };
    });
    assert.equal(fallback.hidden, false, `${label}: senza appunti deve comparire il campo`);
    assert.equal(fallback.readonly, true, `${label}: il campo deve essere di sola lettura`);
    assert.equal(fallback.value, row, `${label}: il campo deve contenere la stessa riga`);
    assert.equal(fallback.selected, true, `${label}: il campo deve essere selezionato`);
    report(
      `riga per la classe senza appunti, ${label}`,
      'la riga compare in un campo di sola lettura gia selezionato'
    );
    await context.close();
  }

  /* ---- impronte non valide: la riga dice no (#230, revisione) ---- */
  {
    const { context, page } = await newSession(browser, config, {
      viewport: { width: 1280, height: 800 },
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await context.route('**/fingerprints/memorized-70m.json*', (route) => {
      // File non valido, non mancante: una 404 farebbe scrivere a Chromium
      // \u00abFailed to load resource\u00bb in console e il controllo finale
      // fallirebbe (#230, revisione).
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto(`${origin}/#c`);
    await page.waitForTimeout(150);
    await page.waitForFunction(
      (expected) => document.getElementById('c-fp-status').textContent === expected,
      INVALID,
      { timeout: 90000 }
    );
    await page.click('#c-run');
    await page.waitForFunction(
      () => !document.getElementById('c-result').hidden,
      null,
      { timeout: 240000 }
    );
    await page.waitForTimeout(300);
    await page.click('#c-class-copy');
    await page.waitForFunction(async () => {
      const text = await navigator.clipboard.readText();
      return text.split('\t').length === 6;
    }, null, { timeout: 15000 });
    const row = await page.evaluate(() => navigator.clipboard.readText());
    const fields = row.split('\t');
    assert.match(row, CLASS_ROW, `riga non valida: "${row}"`);
    assert.equal(
      fields[5],
      'no',
      'senza verifica la corsa non e completa: la riga non deve entrare nei totali della classe'
    );
    assert.equal(fields[3], '0', 'con le impronte non valide non ci sono testi verificati');
    report(
      'impronte non valide',
      `la riga finisce con "no" (${fields[2]} testi, 0 verificati): "${row}"`
    );
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');
  console.log('\n230: tutte le prove verdi.');
}

runMain(main);
