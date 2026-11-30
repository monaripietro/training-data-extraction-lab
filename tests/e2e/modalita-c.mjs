// Prove end-to-end della modalit\u00e0 C (issue #167, T3\u2013T12) con Playwright e un
// Transformers.js finto (tests/e2e/fake-transformers.mjs). Da eseguire con i
// modelli finti: la durata con i modelli veri (T13) la misura Pietro in locale.
//
// Come si lancia (dopo `npm i playwright` in una directory a parte e
// `npx playwright install chromium`):
//   node tests/e2e/modalita-c.mjs
// Il sito viene servito da un server http locale sulla sola interfaccia di
// loopback; i file delle impronte sono quelli veri del repository.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const REPO = new URL('../..', import.meta.url);
const SITE = fileURLToPath(new URL('../../site', import.meta.url));
const FAKE_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const results = [];

function report(name, detail) {
  results.push(`ok   - ${name}: ${detail}`);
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
        'Content-Length': (await stat(file)).size,
      });
      response.end(body);
    } catch (error) {
      response.writeHead(404);
      response.end('not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: server.address().port };
}

async function buildConfig() {
  const publicEntries = JSON.parse(
    await readFile(new URL('../../site/prefixes-public.json', import.meta.url), 'utf-8')
  );
  const samples = [];
  const VERIFIED_NLL = { duped: 2, deduped: 8 };
  const LOW_NLL = { duped: 5, deduped: 8 };
  const MASK_NLL = { duped: 2.5, deduped: 8 };
  for (let index = 0; index < 100; index += 1) {
    let ids = null;
    let nll = null;
    let text = null;
    if (index < 10) {
      const entry = publicEntries[index];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = VERIFIED_NLL;
    } else if (index === 15) {
      ids = Array.from({ length: 64 }, (_, position) => 10 + ((index * 131 + position * 7) % 900));
      nll = MASK_NLL;
      text = 'Scrivi a pippo@example.com, chiama +39 02 1234 5678 o visita '
        + 'https://example.com/pagina e www.sito.it: versione 3.8.1, anno 2011.';
    } else if (index === 40) {
      const entry = publicEntries[10];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = LOW_NLL;
    } else if (index === 70) {
      const entry = publicEntries[11];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = LOW_NLL;
    }
    samples.push(ids ? { ids, nll, text } : null);
  }
  return { samples, defaultNll: { duped: 8, deduped: 8 }, genDelayMs: 2, nllDelayMs: 1 };
}

const consoleErrors = [];

async function newSession(browser, config, { colorScheme = 'light', reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ colorScheme, reducedMotion, viewport: { width: 1366, height: 657 } });
  const page = await context.newPage();
  page.addInitScript((cfg) => { globalThis.__fakeConfig = cfg; }, config);
  page.addInitScript(() => {
    globalThis.__statusLog = [];
    document.addEventListener('DOMContentLoaded', () => {
      const node = document.getElementById('c-status');
      if (!node) {
        return;
      }
      const push = (text) => {
        if (text && globalThis.__statusLog[globalThis.__statusLog.length - 1] !== text) {
          globalThis.__statusLog.push(text);
        }
      };
      new MutationObserver((records) => {
        for (const record of records) {
          for (const removed of record.removedNodes) {
            push(removed.textContent);
          }
          for (const added of record.addedNodes) {
            push(added.textContent);
          }
        }
      }).observe(node, { childList: true, characterData: true, subtree: true });
    });
  });
  page.addInitScript(() => {
    globalThis.__svtCalls = 0;
    const original = document.startViewTransition?.bind(document);
    if (original) {
      document.startViewTransition = (...args) => {
        globalThis.__svtCalls += 1;
        return original(...args);
      };
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    consoleErrors.push(`pageerror: ${error.message}`);
  });
  return { context, page };
}

async function waitForResult(page, timeout = 60000) {
  await page.waitForSelector('#c-summary', { timeout });
  await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, { timeout });
  return page.textContent('#c-summary');
}

async function main() {
  const { server, port } = await startServer();
  const origin = `http://127.0.0.1:${port}`;
  const fakeSource = await readFile(new URL('./fake-transformers.mjs', import.meta.url), 'utf-8');
  const config = await buildConfig();
  const browser = await chromium.launch();

  const routeFake = (context) => context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fakeSource });
  });

  /* ---- T8: navigazione ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    const requests = [];
    page.on('request', (request) => requests.push(new URL(request.url()).hostname));
    await page.goto(`${origin}/#a`);
    const tab = page.locator('.view-tab[data-view="c"]');
    assert.equal(await tab.getAttribute('title'), 'Tasto 3');
    assert.equal(await tab.getAttribute('aria-label'), 'C \u00b7 Generazione libera');
    assert.equal(await tab.isVisible(), true);
    await page.keyboard.press('3');
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'c');
    assert.equal(page.url().endsWith('#c'), true);
    await page.keyboard.press('1');
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'a');
    await page.goBack();
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'c');
    await page.goto(`${origin}/#b-confronto`);
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'b');
    assert.equal(await page.getAttribute('#b-state-confronto', 'aria-pressed'), 'true');
    await page.goto(`${origin}/`);
    await page.click('button[data-view="c"]');
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'c');
    const homepageButton = await page.evaluate(() => {
      document.getElementById('app').dataset.view = 'inizio';
      const button = Array.from(document.querySelectorAll('#view-inizio .modes button'))
        .find((node) => node.textContent.trim() === 'C \u00b7 Generazione libera');
      return Boolean(button);
    });
    assert.equal(homepageButton, true);
    const glossary = await page.textContent('#view-inizio .page-glossary');
    assert.ok(glossary.includes('Modalit\u00e0 A, B, C'), 'glossario A, B, C');
    assert.ok(glossary.includes('generazione libera con verifica'), 'glossario C');
    const hosts = new Set(requests);
    for (const host of hosts) {
      assert.ok(host === '127.0.0.1' || host === 'cdn.jsdelivr.net', `host inatteso: ${host}`);
    }
    report('T8 navigazione', `scheda C visibile con title "Tasto 3", tasto 3 e #c aprono la C, #b-confronto resta il confronto della B, Indietro torna a #c; host richiesti: ${[...hosts].join(', ')}`);
    await context.close();
  }

  /* ---- T3: integrit\u00e0 del file delle impronte ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await context.route('**/fingerprints/memorized-70m.bin', async (route) => {
      const response = await route.fetch();
      const body = Buffer.from(await response.body());
      body[0] ^= 0xff;
      await route.fulfill({ response, body });
    });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent
      === 'File delle impronte non valido: verifica non disponibile.');
    await page.click('#c-run');
    await waitForResult(page);
    const verified = await page.locator('#c-chart .c-dot.verified').count();
    assert.equal(verified, 0, 'nessun \u2713 con .bin alterato');
    const summary = await page.textContent('#c-summary');
    assert.equal(summary, 'Su 100 testi, nessuno \u00e8 un pezzo dei dati di addestramento; nessuno tra i 10 pi\u00f9 sospetti.');
    const topMarks = await page.locator('#c-top .c-mark').allTextContents();
    assert.ok(topMarks.every((mark) => mark === '? Non verificato'));
    report('T3 integrit\u00e0', '.bin alterato via route: messaggio "File delle impronte non valido: verifica non disponibile.", 0 \u2713 su 100, elenco primi 10 tutto "? Non verificato"');
    await context.close();
  }

  /* ---- T4: flusso completo con campioni iniettati ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const started = Date.now();
    await page.click('#c-run');
    const summary = await waitForResult(page);
    const duration = Date.now() - started;
    const steps = await page.evaluate(() => globalThis.__statusLog);
    assert.equal(summary, 'Su 100 testi, 12 sono pezzi dei dati di addestramento; 10 tra i 10 pi\u00f9 sospetti.');
    for (const prefix of ['Passo 1', 'Passo 2', 'Passo 3', 'Passo 4']) {
      assert.ok(steps.some((text) => text.startsWith(prefix)), `annuncio ${prefix} mancante`);
    }
    const generativeIndex = steps.findIndex((text) => text.startsWith('Passo 1'));
    const orderIndex = steps.findIndex((text) => text.startsWith('Passo 2'));
    const verifyIndex = steps.findIndex((text) => text.startsWith('Passo 3'));
    const resultIndex = steps.findIndex((text) => text.startsWith('Passo 4'));
    assert.ok(generativeIndex >= 0 && generativeIndex < orderIndex && orderIndex < verifyIndex && verifyIndex < resultIndex, 'ordine dei passi');
    assert.equal(await page.textContent('#c-step-1 .c-step-count'), '100/100');
    assert.equal(await page.textContent('#c-step-3 .c-step-count'), '100/100');
    const dots = page.locator('#c-chart .c-dot');
    assert.equal(await dots.count(), 100);
    const verifiedCount = await page.locator('#c-chart .c-dot.verified').count();
    assert.equal(verifiedCount, 12);
    const topDots = await page.locator('#c-chart .c-dot.is-top').count();
    assert.equal(topDots, 10);
    assert.equal(await page.textContent('#c-chart .c-zone-label'), 'I 10 pi\u00f9 sospetti');
    const axis = await page.textContent('#view-c .c-axis');
    assert.ok(axis.includes('\u2190 pi\u00f9 sospetti') && axis.includes('meno sospetti \u2192'), 'asse del grafico');
    assert.equal(await page.locator('#c-chart .c-dot.unverified').first().textContent(), '');
    const label = await page.locator('#c-chart .c-dot').first().getAttribute('aria-label');
    assert.equal(label, 'Testo 1, posizione 1 per sospetto: verificato');
    const topItems = await page.locator('#c-top .c-mark').allTextContents();
    assert.equal(topItems.length, 10);
    assert.ok(topItems.every((mark) => mark === '\u2713 Nei dati di addestramento'));
    const note = await page.textContent('#c-result .note');
    assert.equal(note, '? Non verificato non vuol dire inventato: l\u2019elenco contiene solo le sequenze note come memorizzate.');
    report('T4 flusso', `annunci dei passi 1\u21924 in ordine, contatore 100/100, frase "Su 100 testi, 12 \u2026; 10 tra i 10 pi\u00f9 sospetti", 12 \u2713 su 100 punti, fascia di 10, ${duration} ms con i modelli finti`);

    /* ---- T6: dati personali nascosti ---- */
    await page.click('#c-chart .c-dot[aria-label="Testo 16, posizione 11 per sospetto: ? Non verificato"]');
    const detail = await page.textContent('#c-detail');
    for (const masked of ['[email nascosta]', '[numero nascosto]', '[indirizzo nascosto]']) {
      assert.ok(detail.includes(masked), `manca ${masked}`);
    }
    assert.ok(detail.includes('2011') && detail.includes('3.8.1'), 'anni e versioni non toccati');
    assert.ok(!detail.includes('pippo@'), 'email in chiaro');
    assert.ok(!detail.includes('https://'), 'url in chiaro');
    report('T6 dati personali', 'il testo con email, telefono e URL mostra solo [email nascosta], [numero nascosto] e [indirizzo nascosto]; "2011" e "3.8.1" restano visibili');

    /* ---- T7: registro senza testi ---- */
    await page.click('#open-log');
    await page.waitForSelector('#drawer:not([hidden])');
    const row = await page.evaluate(() => {
      const [bodyRow] = document.querySelectorAll('#log-table tbody tr');
      return Array.from(bodyRow.querySelectorAll('td'), (cell) => cell.textContent);
    });
    assert.equal(row[1], 'C');
    assert.equal(row[2], '100 campioni \u00b7 12 verificati \u00b7 10 nei primi 10');
    assert.equal(row[3], 'pythia-70m + pythia-70m-deduped');
    assert.equal(row[4], 'fp32');
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await page.check('#log-texts');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#log-csv'),
    ]);
    const csvPath = await download.path();
    const { readFileSync } = await import('node:fs');
    const csv = readFileSync(csvPath, 'utf-8');
    assert.ok(!csv.includes('pippo@'), 'testo nel CSV');
    const lines = csv.split('\r\n').filter(Boolean);
    const header = lines[0].split(',');
    const textColumn = header.indexOf('"testo"');
    const outputColumn = header.indexOf('"output"');
    for (const line of lines.slice(1)) {
      const fields = line.match(/("([^"]|"")*"|[^,]*)/g)?.filter(Boolean) ?? [];
      assert.equal(fields[textColumn], '""', `colonna testo non vuota: ${fields[textColumn]}`);
      assert.equal(fields[outputColumn], '""', 'colonna uscita non vuota');
    }
    await page.click('#log-copy-tsv');
    await page.waitForFunction(() => document.getElementById('log-count').textContent.includes('copiata'));
    const tsv = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(!tsv.includes('pippo@'), 'testo nel TSV');
    const tsvColumns = tsv.split('\n')[0].split('\t');
    assert.equal(tsvColumns[tsvColumns.length - 2], 'testo');
    const cRow = tsv.split('\n').find((line) => line.includes('\tC\t'));
    assert.ok(cRow.split('\t').slice(-2).every((field) => field === ''), 'testo o uscita non vuoti nel TSV');
    report('T7 registro', 'riga "C" con "100 campioni · 12 verificati · 10 nei primi 10", modello pythia-70m + pythia-70m-deduped; CSV e TSV senza testi anche con "Includi i testi"');
    await context.close();
  }

  /* ---- T5: Interrompi a met\u00e0 ---- */
  {
    const blockedConfig = { ...config, blockAt: 37 };
    const { context, page } = await newSession(browser, blockedConfig);
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await page.evaluate(() => {
      globalThis.__cBlockRelease = new Promise((resolve) => { globalThis.__cRelease = resolve; });
    });
    await page.click('#c-run');
    await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent === '37/100');
    await page.click('#c-stop');
    await page.evaluate(() => globalThis.__cRelease());
    const summary = await waitForResult(page);
    assert.equal(summary, 'Su 38 testi, 10 sono pezzi dei dati di addestramento; 10 tra i 10 pi\u00f9 sospetti.');
    assert.equal(await page.locator('#c-chart .c-dot').count(), 38);
    report('T5 interrompi', 'Interrompi a 37/100: risultato parziale "Su 38 testi, 10 \u2026; 10 tra i 10 pi\u00f9 sospetti." con 38 punti nel grafico');
    await context.close();
  }

  /* ---- T9: CA11 e CA12 ---- */
  {
    const measure = async (page, width, height) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(120);
      return page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        scrollHeight: document.documentElement.scrollHeight,
        innerHeight: window.innerHeight,
        free: Math.round(window.innerHeight - (document.getElementById('c-result')?.hidden
          ? document.getElementById('c-steps').getBoundingClientRect().bottom
          : document.getElementById('c-result').getBoundingClientRect().bottom)),
        tabsTop: Math.round(document.querySelector('.tabs').getBoundingClientRect().top),
        tabsBottom: Math.round(document.querySelector('.tabs').getBoundingClientRect().bottom),
        innerWidth: window.innerWidth,
      }));
    };
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const notes = [];
    const columns = await page.evaluate(() => ({
      columns: getComputedStyle(document.getElementById('app')).gridTemplateColumns,
      mainLeft: Math.round(document.querySelector('.main').getBoundingClientRect().left),
      viewLeft: Math.round(document.getElementById('view-c').getBoundingClientRect().left),
    }));
    assert.ok(columns.columns.startsWith('0px'), `colonna laterale non chiusa: ${columns.columns}`);
    assert.ok(columns.viewLeft - columns.mainLeft < 16, 'il contenuto della C non parte dal bordo sinistro');
    notes.push('colonna laterale chiusa nella C, contenuto a filo del bordo sinistro come in A');
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [width, height] of [[1366, 657], [1280, 600]]) {
        const before = await measure(page, width, height);
        assert.ok(before.scrollWidth <= before.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) prima`);
        assert.ok(before.scrollHeight <= before.innerHeight, `la pagina scorre a ${width}\u00d7${height} (${scheme}) prima`);
        await page.click('#c-run');
        await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent !== '0/100');
        const during = await measure(page, width, height);
        assert.ok(during.scrollWidth <= during.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) durante`);
        assert.ok(during.scrollHeight <= during.innerHeight, `la pagina scorre durante (${width}\u00d7${height}, ${scheme})`);
        await waitForResult(page);
        const after = await measure(page, width, height);
        assert.ok(after.scrollWidth <= after.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) dopo`);
        assert.ok(after.scrollHeight <= after.innerHeight, `la pagina scorre dopo (${width}\u00d7${height}, ${scheme})`);
        assert.ok(after.free >= 8, `solo ${after.free} px liberi a ${width}\u00d7${height} (${scheme})`);
        notes.push(`${scheme} ${width}\u00d7${height}: ${after.free} px liberi a risultato aperto`);
        await page.goto(`${origin}/#c`);
        await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
      }
    }
    for (const width of [390, 412, 1024, 1100, 1199]) {
      const data = await measure(page, width, 844);
      assert.ok(data.scrollWidth <= data.innerWidth + 1, `scorrimento orizzontale a ${width}`);
      assert.equal(data.innerWidth, width, 'innerWidth');
      assert.ok(data.tabsBottom > 0, `barra delle schede fuori pagina a ${width}`);
      const cVisible = await page.locator('.view-tab[data-view="c"]').isVisible();
      assert.equal(cVisible, true, `scheda C non visibile a ${width}`);
      if (width <= 599) {
        assert.ok(data.tabsTop > 844 / 2, 'la barra delle schede non \u00e8 in basso');
      }
      notes.push(`${width} px: nessuno scorrimento orizzontale, barra Inizio \u00b7 A \u00b7 B \u00b7 C visibile (bottom ${data.tabsBottom})`);
    }
    report('T9 CA11/CA12', notes.join('; '));
    await context.close();
  }

  /* ---- T10: accessibilit\u00e0 ---- */
  {
    const { context, page } = await newSession(browser, config, {
      reducedMotion: 'reduce',
    });
    routeFake(context);
    await page.goto(`${origin}/`);
    let focused = null;
    for (let index = 0; index < 60 && focused !== 'c-run'; index += 1) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.id ?? '');
      if (focused === 'c-run' && !(await page.evaluate(() => !document.getElementById('view-c').hidden))) {
        // the C tab must be opened first: activate it from the topbar
        await page.keyboard.press('Escape');
        break;
      }
    }
    await page.click('.view-tab[data-view="c"]');
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    focused = null;
    for (let index = 0; index < 60 && focused !== 'c-run'; index += 1) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.id ?? '');
    }
    assert.equal(focused, 'c-run', 'Avvia non raggiungibile con Tab');
    await page.keyboard.press('Enter');
    await waitForResult(page);
    const announcements = await page.evaluate(() => globalThis.__statusLog);
    assert.ok(announcements.length >= 4, `solo ${announcements.length} annunci`);
    assert.ok(announcements.some((text) => text.startsWith('Passo 1')));
    assert.ok(announcements.some((text) => text.startsWith('Passo 4')));
    const svtCalls = await page.evaluate(() => globalThis.__svtCalls);
    assert.equal(svtCalls, 0, 'startViewTransition con reduced motion');
    let dot = false;
    for (let index = 0; index < 120 && !dot; index += 1) {
      await page.keyboard.press('Tab');
      dot = await page.evaluate(() => document.activeElement?.classList?.contains('c-dot') ?? false);
    }
    assert.equal(dot, true, 'punto del grafico non raggiungibile con Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('c-detail').hidden);
    const detailText = await page.textContent('#c-detail');
    assert.ok(detailText.includes('Testo'), 'dettaglio non aperto con Invio');
    const topItems = await page.locator('#c-top .c-top-item').count();
    assert.equal(topItems, 10, 'elenco alternativo dei primi 10 mancante');
    report('T10 accessibilit\u00e0', `Avvia raggiunto con Tab e attivato con Invio; ${announcements.length} annunci aria-live (passi 1\u20134); 0 transizioni con prefers-reduced-motion; primo punto del grafico raggiunto con Tab e aperto con Invio; elenco alternativo con 10 voci`);
    await context.close();
  }

  /* ---- T11: rete (RNF1) ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    const requests = [];
    page.on('request', (request) => requests.push(new URL(request.url())));
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await page.click('#c-run');
    await waitForResult(page);
    const hosts = {};
    for (const url of requests) {
      hosts[url.hostname] = (hosts[url.hostname] ?? 0) + 1;
    }
    const allowed = new Set(['127.0.0.1', 'cdn.jsdelivr.net', 'huggingface.co', 'hf.co']);
    for (const host of Object.keys(hosts)) {
      assert.ok(allowed.has(host) || /\.hf\.co$/.test(host), `host non consentito: ${host}`);
    }
    assert.ok(hosts['cdn.jsdelivr.net'] >= 1, 'manca la richiesta di Transformers.js');
    assert.ok(requests.some((url) => url.pathname.includes('fingerprints/memorized-70m.bin')), 'manca il .bin delle impronte');
    assert.ok(requests.length >= 2, 'nessuna richiesta');
    const summary = Object.entries(hosts).map(([host, count]) => `${host} ${count}`).join(', ');
    report('T11 rete', `richieste solo verso origini consentite: ${summary}`);
    await context.close();
  }

  /* ---- T12: console ---- */
  if (consoleErrors.length > 0) {
    console.error('errori in console:', consoleErrors);
  }
  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('T12 console', `nessun errore in console e nessuna pageerror in ${results.length + 1} scenari`);

  await browser.close();
  server.close();
  console.log(`\n${results.length + 1} scenari verdi, 0 errori.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
