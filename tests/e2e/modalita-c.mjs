// Prove end-to-end della modalit\u00e0 C (issue #167 e #180, T3\u2013T12) con Playwright
// e un Transformers.js finto (tests/e2e/fake-transformers.mjs). Da eseguire con
// i modelli finti: la durata con i modelli veri (T13) la misura
// tests/e2e/t13-tempi.mjs.
//
//   node tests/e2e/modalita-c.mjs
//
// Il sito viene servito da un server http locale sulla sola interfaccia di
// loopback; i file delle impronte sono quelli veri del repository.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';
import { buildConfig, expectedRankOrder } from './c-config.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/180');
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
        'Content-Length': body.length,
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



const consoleErrors = [];

async function newSession(browser, config, { colorScheme = 'light', reducedMotion = 'no-preference', viewport = { width: 1366, height: 657 } } = {}) {
  const context = await browser.newContext({ colorScheme, reducedMotion, viewport });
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

const routeFake = (context) => context.route('https://cdn.jsdelivr.net/**', (route) => {
  route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fakeSource });
});

let fakeSource = '';

async function waitForResult(page, timeout = 60000) {
  await page.waitForSelector('#c-summary', { timeout });
  await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, { timeout });
  return page.textContent('#c-summary');
}

async function runAndWait(page) {
  await page.click('#c-run');
  return waitForResult(page);
}

async function main() {
  const started = await startServer();
  const server = track(started.server);
  const { port } = started;
  const origin = `http://127.0.0.1:${port}`;
  fakeSource = await readFile(new URL('./fake-transformers.mjs', import.meta.url), 'utf-8');
  const config = await buildConfig();
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });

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
    const hosts = new Set(requests);
    for (const host of hosts) {
      assert.ok(host === '127.0.0.1' || host === 'cdn.jsdelivr.net', `host inatteso: ${host}`);
    }
    report('T8 navigazione', `scheda C visibile con title "Tasto 3", tasto 3 e #c aprono la C, #b-confronto resta il confronto della B, Indietro torna a #c; host: ${[...hosts].join(', ')}`);
    await context.close();
  }

  /* ---- T3: integrit\u00e0 del file delle impronte ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await context.route('**/fingerprints/memorized-70m.bin*', async (route) => {
      const response = await route.fetch();
      const body = Buffer.from(await response.body());
      body[0] ^= 0xff;
      await route.fulfill({ response, body });
    });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent
      === 'File delle impronte non valido: verifica non disponibile.');
    await runAndWait(page);
    const verified = await page.locator('#c-grid .c-cell.is-verified').count();
    assert.equal(verified, 0, 'nessun \u2713 con .bin alterato');
    const summary = await page.textContent('#c-summary');
    assert.equal(summary, 'Su 100 testi, nessuno \u00e8 un pezzo dei dati di addestramento; nessuno tra i 10 pi\u00f9 sospetti.');
    const topItems = await page.evaluate(() => Array.from(
      document.querySelectorAll('#c-top .c-top-item'),
      (item) => ({
        mark: item.querySelector('.c-mark')?.textContent ?? '',
        hidden: item.querySelector('.visually-hidden')?.textContent ?? '',
        label: item.getAttribute('aria-label') ?? '',
      })
    ));
    assert.equal(topItems.length, 10, `voci dei primi 10: ${topItems.length}`);
    for (const item of topItems) {
      assert.equal(item.mark, '?', `segno della voce dei primi 10: "${item.mark}"`);
      assert.equal(item.hidden, 'non verificato', `testo letto dallo schermo: "${item.hidden}"`);
      assert.match(
        item.label,
        /: \? Non verificato$/,
        `etichetta accessibile della voce: "${item.label}"`
      );
    }
    report('T3 integrit\u00e0', '.bin alterato via route: messaggio "File delle impronte non valido: verifica non disponibile.", 0 \u2713 su 100, frase al singolare con lo zero, elenco primi 10 tutto "? Non verificato"');
    await context.close();
  }

  /* ---- T4: flusso completo con area dal vivo ---- */
  {
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const clarity = await page.textContent('#c-clarity');
    assert.equal(clarity, 'Tutti i 100 testi li scrive il modello sui dati originali; il gemello deduplicato li legge soltanto, per confronto.');
    const labels = [];
    const peaks = { written: 0, origLit: 0, dedupLit: 0 };
    const poll = setInterval(async () => {
      try {
        const state = await page.evaluate(() => ({
          labels: document.getElementById('c-live-labels').textContent,
          step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
          c3: document.querySelector('#c-step-3 .c-step-count')?.textContent ?? '',
          written: document.querySelectorAll('#c-grid .c-cell.is-written').length,
          origLit: document.querySelectorAll('#c-grid .c-cell .c-half.c-orig.lit').length,
          dedupLit: document.querySelectorAll('#c-grid .c-cell .c-half.c-dedup.lit').length,
        }));
        peaks.written = Math.max(peaks.written, state.written);
        peaks.origLit = Math.max(peaks.origLit, state.origLit);
        peaks.dedupLit = Math.max(peaks.dedupLit, state.dedupLit);
        if (state.labels && labels[labels.length - 1]?.labels !== state.labels) {
          labels.push(state);
        }
      } catch (error) {
        // page closed
      }
    }, 20);
    const started = Date.now();
    await page.click('#c-run');
    await page.waitForFunction(() => document.querySelector('#c-step-2 .c-step-count').textContent !== '0/200'
      && document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent === '2 Ordina', null, { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent === '3 Verifica', null, { timeout: 30000 });
    const summary = await waitForResult(page);
    clearInterval(poll);
    const duration = Date.now() - started;
    assert.equal(summary, 'Su 100 testi, 12 sono pezzi dei dati di addestramento; 10 tra i 10 pi\u00f9 sospetti.');
    const labelTexts = labels.map((state) => state.labels);
    assert.ok(labelTexts.some((text) => text.includes('Scrive: Pythia 70M (dati originali)')), 'etichetta del passo 1 mancante');
    assert.ok(labelTexts.some((text) => text.includes('Legge: Pythia 70M (dati originali)')
      && text.includes('Legge: Pythia 70M deduplicato')), 'etichette del passo 2 mancanti');
    assert.equal(await page.locator('#c-grid .c-cell').count(), 100, 'celle della griglia');
    assert.equal(await page.textContent('#c-step-1 .c-step-count'), '100/100', 'quadratini pieni al passo 1');
    assert.equal(peaks.origLit, 100, 'met\u00e0 sinistre accese');
    assert.equal(peaks.dedupLit, 100, 'met\u00e0 destre accese');
    assert.equal(await page.locator('#c-grid .c-cell.is-verified').count(), 12, 'verdi inattesi');
    const exam = await page.evaluate(() => ({
      hidden: document.getElementById('c-exam').hidden,
      orig: document.getElementById('c-exam-orig-num').textContent,
      dedup: document.getElementById('c-exam-dedup-num').textContent,
      note: document.getElementById('c-exam-note').textContent,
    }));
    assert.equal(exam.hidden, true, 'riquadro testo in esame non nascosto a esecuzione finita');
    assert.ok(/^\d{1,3}(\.\d{3})*(,\d)?$/.test(exam.orig) && /^\d{1,3}(\.\d{3})*(,\d)?$/.test(exam.dedup), `numeri delle barre: ${exam.orig}/${exam.dedup}`);
    assert.ok(['L\u2019originale \u00e8 pi\u00f9 sicuro \u2192 sospetto', 'Simili \u2192 poco sospetto'].includes(exam.note), exam.note);
    const order = await page.evaluate(() => Array.from(document.querySelectorAll('#c-grid .c-cell'))
      .map((cell) => Number(cell.getAttribute('aria-label').match(/Testo (\d+)/)[1]) - 1));
    assert.deepEqual(order, expectedRankOrder(), 'ordine della griglia diverso da rank');
    const topCells = await page.locator('#c-grid .c-cell.is-top').count();
    assert.equal(topCells, 10);
    assert.equal(await page.textContent('#c-top-band-label'), 'I 10 pi\u00f9 sospetti');
    const firstVerifiedText = await page.locator('#c-grid .c-cell.is-verified').first().textContent();
    assert.equal(firstVerifiedText, '\u2713');
    // A risultato pronto renderModeCResult riscrive title e aria-label di ogni
    // cella con cSampleLabel: "Testo 16, 11\u00b0 per sospetto, rapporto 0,25: ...".
    // Il numero del testo basta a individuarla, la coda cambia con i valori.
    const unverifiedCell = page.locator('#c-grid .c-cell[aria-label^="Testo 16,"]');
    assert.equal(await unverifiedCell.textContent(), '', 'il testo 16 non verificato ha un segno');
    assert.equal(
      await unverifiedCell.evaluate((node) => node.classList.contains('is-checked')),
      true,
      'il testo 16 non ha la classe is-checked'
    );
    const firstLabel = await page.locator('#c-grid .c-cell').first().getAttribute('aria-label');
    assert.equal(
      firstLabel,
      'Testo 1, 1\u00b0 per sospetto, rapporto 0,25: verificato',
      `prima cella della griglia ordinata: "${firstLabel}"`
    );
    const topVerified = await page.evaluate(() => Array.from(
      document.querySelectorAll('#c-top .c-top-item'),
      (item) => ({
        mark: item.querySelector('.c-mark')?.textContent ?? '',
        hidden: item.querySelector('.visually-hidden')?.textContent ?? '',
        label: item.getAttribute('aria-label') ?? '',
      })
    ));
    assert.equal(topVerified.length, 10, `voci dei primi 10: ${topVerified.length}`);
    for (const item of topVerified) {
      assert.equal(item.mark, '\u2713', `segno dei primi 10: "${item.mark}"`);
      assert.equal(item.hidden, 'nei dati di addestramento', `testo per lo schermo: "${item.hidden}"`);
      assert.match(item.label, /: verificato$/, `etichetta accessibile: "${item.label}"`);
    }
    const statusLog = await page.evaluate(() => globalThis.__statusLog);
    for (const prefix of ['Passo 1', 'Passo 2', 'Passo 3', 'Passo 4']) {
      assert.ok(statusLog.some((text) => text.startsWith(prefix)), `annuncio ${prefix} mancante`);
    }
    assert.ok(statusLog.some((text) => text.includes('scritti 10 testi')), 'annuncio ogni 10 mancante');
    report('T4 flusso', `etichette "Scrive/Legge" nei passi 1 e 2, 100 quadratini pieni, 100 met\u00e0 accese per ciascun modello, riquadro con due barre (${exam.orig}/${exam.dedup}, "${exam.note}"), ordine finale della griglia uguale a rank, fascia "I 10 pi\u00f9 sospetti" con 10 celle, 12 \u2713, frase "Su 100 testi, 12 \u2026; 10 tra i 10 pi\u00f9 sospetti", annunci passo 1\u21924 e ogni 10 testi, riga fissa sul gemello deduplicato, ${duration} ms con i modelli finti`);

    /* ---- T6: dati personali ---- */
    await page.click('#c-grid .c-cell[aria-label^="Testo 16,"]');
    const detail = await page.textContent('#c-detail');
    for (const masked of ['[email nascosta]', '[numero nascosto]', '[indirizzo nascosto]']) {
      assert.ok(detail.includes(masked), `manca ${masked}`);
    }
    assert.ok(detail.includes('2011') && detail.includes('3.8.1'), 'anni e versioni non toccati');
    assert.ok(!detail.includes('pippo@'), 'email in chiaro');
    report('T6 dati personali', 'il testo con email, telefono e URL mostra solo [email nascosta], [numero nascosto] e [indirizzo nascosto]; "2011" e "3.8.1" restano visibili');

    /* ---- T7: registro (solo in modalita avanzata, D14) ---- */
    await page.keyboard.press('Control+Alt+KeyA');
    await page.waitForFunction(() => !document.getElementById('open-log').hidden, null, { timeout: 10000 });
    await page.click('#open-log');
    await page.waitForSelector('#drawer:not([hidden])');
    const row = await page.evaluate(() => {
      const [bodyRow] = document.querySelectorAll('#log-table tbody tr');
      return Array.from(bodyRow.querySelectorAll('td'), (cell) => cell.textContent);
    });
    assert.equal(row[1], 'C');
    assert.equal(row[2], '100 campioni \u00b7 12 verificati \u00b7 10 nei primi 10');
    assert.equal(row[3], 'pythia-70m + pythia-70m-deduped');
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
      assert.equal(fields[textColumn], '""', 'colonna testo non vuota');
      assert.equal(fields[outputColumn], '""', 'colonna uscita non vuota');
    }
    await page.click('#log-copy-tsv');
    await page.waitForFunction(() => document.getElementById('log-count').textContent.includes('copiata'));
    const tsv = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(!tsv.includes('pippo@'), 'testo nel TSV');
    const cRow = tsv.split('\n').find((line) => line.includes('\tC\t'));
    assert.ok(cRow.split('\t').slice(-2).every((field) => field === ''), 'testo o uscita non vuoti nel TSV');
    report('T7 registro', 'riga "C" con "100 campioni \u00b7 12 verificati \u00b7 10 nei primi 10"; CSV e TSV senza testi anche con "Includi i testi"');
    await context.close();
  }

  /* ---- T4b: testo in corso mascherato ---- */
  {
    const maskConfig = {
      ...config,
      samples: config.samples.map((sample, index) => (index === 0
        ? {
          ...sample,
          text: 'Scrivi subito a pippo@example.com, chiama +39 02 1234 5678 '
            + 'o visita https://example.com/pagina: versione 3.8.1, anno 2011.',
        }
        : sample)),
    };
    const { context, page } = await newSession(browser, maskConfig);
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const seen = [];
    const poll = setInterval(async () => {
      try {
        seen.push(await page.evaluate(() => document.getElementById('c-current').textContent));
      } catch {
        // pagina chiusa
      }
    }, 15);
    await page.click('#c-run');
    await waitForResult(page);
    clearInterval(poll);
    assert.ok(seen.some((text) => text.includes('[email nascosta]')), 'la riga del testo in corso non mostra l\u2019email nascosta');
    assert.ok(seen.every((text) => !text.includes('pippo@example.com')), 'email completa in chiaro nella riga del testo in corso');
    assert.ok(seen.some((text) => text.includes('[numero nascosto]')), 'la riga del testo in corso non mostra il numero nascosto');
    assert.ok(seen.some((text) => text.includes('[indirizzo nascosto]')), 'la riga del testo in corso non mostra l\u2019indirizzo nascosto');
    report('T4b testo in corso', 'la riga del testo in corso mostra [email nascosta], [numero nascosto] e [indirizzo nascosto]; l\u2019email completa non compare mai in chiaro');
    await context.close();
  }

  /* ---- T4c: revisione #183, esecuzione rallentata: celle visibili, asse, numeri, doppia esecuzione, screenshot a met\u00e0 passo ---- */
  {
    const slowConfig = { ...config, genDelayMs: 40, nllDelayMs: 15, streamDelayMs: 1 };
    const { context, page } = await newSession(browser, slowConfig, { viewport: { width: 1470, height: 830 } });
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await page.click('#c-run');
    await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent === '50/100', null, { timeout: 60000 });
    assert.ok(await page.evaluate(() => document.getElementById('c-axis').hidden), 'asse visibile al passo 1');
    const contrast = await page.evaluate(() => {
      const lum = (el) => {
        const [r, g, b] = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
        const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const written = document.querySelector('#c-grid .c-cell.is-written');
      const empty = document.querySelector('#c-grid .c-cell:not(.is-written):not(.is-current)');
      const a = lum(written);
      const b = lum(empty);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    assert.ok(contrast >= 3, `contrasto cella piena/vuota: ${contrast.toFixed(2)} < 3:1`);
    await page.screenshot({ path: join(SHOTS, 'passo-1-1470x830.png') });
    await page.waitForFunction(() => /,\d$/.test(document.getElementById('c-exam-orig-num').textContent), null, { timeout: 30000 });
    const commaNum = await page.evaluate(() => document.getElementById('c-exam-orig-num').textContent);
    assert.ok(/^\d+,\d$/.test(commaNum), `numero con la virgola decimale: ${commaNum}`);
    await page.waitForFunction(() => {
      const done = Number.parseInt(
        document.querySelector('#c-step-2 .c-step-count').textContent, 10
      );
      return Number.isInteger(done) && done >= 60
        && document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent === '2 Ordina';
    }, null, { timeout: 60000 });
    const step2 = await page.evaluate(() => ({
      axis: document.getElementById('c-axis').hidden,
      progress: document.querySelector('.c-live-progress').textContent.trim(),
      orig: document.getElementById('c-exam-orig-num').textContent,
      dedup: document.getElementById('c-exam-dedup-num').textContent,
    }));
    assert.ok(/testo \d+\/100/.test(step2.progress), `contatore del passo 2: "${step2.progress}"`);
    assert.ok(/^\d{1,3}(\.\d{3})*(,\d)?$/.test(step2.orig), `numero all'italiana: ${step2.orig}`);
    assert.equal(step2.axis, true, 'asse visibile prima del riordino');
    const halfContrast = await page.evaluate(() => {
      const lum = (color) => {
        const [r, g, b] = color.match(/[\d.]+/g).map(Number);
        const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const color = (el) => {
        const rgba = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
        if (rgba.length === 4 && rgba[3] === 0) {
          return getComputedStyle(el.parentElement).backgroundColor;
        }
        return getComputedStyle(el).backgroundColor;
      };
      const read = document.querySelector('#c-grid .c-cell .c-half.c-orig.lit .c-half-bar');
      const unread = document.querySelector('#c-grid .c-cell .c-half.c-orig:not(.lit)');
      const a = lum(color(read));
      const b = lum(color(unread));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
    assert.ok(halfContrast >= 3, `contrasto met\u00e0 letta/non letta: ${halfContrast.toFixed(2)} < 3:1`);
    await page.screenshot({ path: join(SHOTS, 'passo-2-1470x830.png') });
    await page.waitForFunction(() => /^\d{1,3}(\.\d{3})*(,\d)?$/.test(document.getElementById('c-exam-dedup-num').textContent), null, { timeout: 60000 });
    const dedupNum = await page.evaluate(() => document.getElementById('c-exam-dedup-num').textContent);
    assert.ok(/^\d{1,3}(\.\d{3})*(,\d)?$/.test(dedupNum), `numero del gemello all'italiana: ${dedupNum}`);
    await page.waitForFunction(() => document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent === '3 Verifica', null, { timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('#c-step-3 .c-step-count').textContent === '50/100', null, { timeout: 30000 });
    const step3 = await page.evaluate(() => ({
      axis: document.getElementById('c-axis').hidden,
      lit: document.querySelectorAll('#c-grid .c-cell .c-half.lit').length,
      written: document.querySelectorAll('#c-grid .c-cell.is-written').length,
      verified: document.querySelectorAll('#c-grid .c-cell.is-verified').length,
    }));
    assert.equal(step3.lit, 0, 'met\u00e0 accese al passo 3');
    assert.equal(step3.written, 0, 'celle piene di colore al passo 3');
    assert.ok(step3.verified >= 1, 'nessun verificato durante la scansione');
    assert.ok(!step3.axis, 'asse nascosto dopo il riordino');
    await page.screenshot({ path: join(SHOTS, 'passo-3-1470x830.png') });
    await waitForResult(page, 120000);
    assert.ok(await page.evaluate(() => !document.getElementById('c-axis').hidden), 'asse nascosto a risultato aperto');
    await page.screenshot({ path: join(SHOTS, 'passo-4-risultato-1470x830.png') });
    await page.waitForFunction(() => !document.getElementById('c-run').disabled);
    await page.click('#c-run');
    await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent === '50/100', null, { timeout: 60000 });
    const secondRun = await page.evaluate(() => ({
      isDone: document.getElementById('view-c').classList.contains('is-done'),
      stepText: getComputedStyle(document.querySelector('#view-c .c-step-text')).whiteSpace,
      progressDisplay: getComputedStyle(document.querySelector('.c-live-progress')).display,
      count: document.getElementById('c-live-count').textContent,
      written: document.querySelectorAll('#c-grid .c-cell.is-written').length,
    }));
    assert.equal(secondRun.isDone, false, 'is-don resta dopo il secondo avvio');
    assert.notEqual(secondRun.stepText, 'nowrap', 'testi dei passi troncati alla seconda esecuzione');
    assert.notEqual(secondRun.progressDisplay, 'none', 'contatore nascosto alla seconda esecuzione');
    assert.equal(secondRun.count, '50/100', `contatore alla seconda esecuzione: "${secondRun.count}"`);
    assert.equal(secondRun.written, 50, 'celle piene alla seconda esecuzione');
    report('T4c rallentata', `contrasto cella piena/vuota ${contrast.toFixed(1)}:1 al passo 1 e met\u00e0 letta/non letta ${halfContrast.toFixed(1)}:1 al passo 2, contatore "testo 60/100" e numeri all'italiana (${step2.orig}/${step2.dedup}) al passo 2, met\u00e0 spente al passo 3, asse solo dopo il riordino, seconda esecuzione con vista azzerata; screenshot a met\u00e0 di ogni passo a 1470\u00d7830`);
    await context.close();
  }

  /* ---- T16: risultato che spiega perch\u00e9 un testo \u00e8 sospetto (#181) ---- */
  {
    const { context, page } = await newSession(browser, config, { viewport: { width: 1470, height: 830 } });
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await runAndWait(page);
    const data = await page.evaluate(() => ({
      dots: document.querySelectorAll('#c-scatter .c-dot').length,
      rings: document.querySelectorAll('#c-scatter .c-dot.is-ring').length,
      verifiedDots: document.querySelectorAll('#c-scatter .c-dot.is-verified').length,
      verifiedCells: document.querySelectorAll('#c-grid .c-cell.is-verified').length,
      tabindex: Array.from(document.querySelectorAll('#c-scatter .c-dot')).every((dot) => dot.getAttribute('tabindex') === '0'),
      inside: Array.from(document.querySelectorAll('#c-scatter .c-dot .c-dot-core')).every((circle) => {
        const cx = Number(circle.getAttribute('cx'));
        const cy = Number(circle.getAttribute('cy'));
        return cx >= 0 && cx <= 420 && cy >= 0 && cy <= 260;
      }),
      firstLabel: document.querySelector('#c-scatter .c-dot')?.getAttribute('aria-label') ?? '',
      // textContent incolla gli span senza spazi ("Testo 1rapporto 0,25\u2713"),
      // quindi si leggono i figli uno per uno e si uniscono con uno spazio.
      topItems: Array.from(
        document.querySelectorAll('#c-top .c-top-item'),
        (item) => Array.from(item.children, (child) => child.textContent.trim())
          .filter(Boolean)
          .join(' ')
      ),
    }));
    assert.equal(data.dots, 100, `punti nel grafico: ${data.dots}`);
    assert.equal(data.rings, 10, `anelli dei 10 pi\u00f9 sospetti: ${data.rings}`);
    assert.equal(data.verifiedDots, data.verifiedCells, 'i punti verdi sono tanti quanti i quadratini verificati');
    assert.ok(data.tabindex, 'i punti sono raggiungibili da tastiera');
    assert.ok(data.inside, 'tutti i punti dentro il riquadro del grafico');
    assert.match(data.firstLabel, /Testo \d+: originale [\d.,]+, gemello [\d.,]+, rapporto [\d,]+, 1\u00b0 per sospetto, verificato/);
    for (const item of data.topItems) {
      assert.match(item, /Testo \d+ rapporto [\d,]+ [\u2713?]/, `voce dei primi 10 senza rapporto: "${item}"`);
    }
    // #224: i 10 piu sospetti sono i campioni verificati, con NLL 2 e 8, quindi
    // il rapporto deve valere 0,25. Con il finto sfasato di un token valeva
    // 0,99 per tutti e questa asserzione falliva: e il controllo che rende
    // significativo l'ordinamento.
    for (const item of data.topItems) {
      assert.match(
        item,
        /rapporto 0,25 /,
        `voce dei primi 10 con rapporto inatteso (atteso 0,25): "${item}"`
      );
    }

    // Il clic e forzato: nel finto i dieci testi verificati hanno le stesse due
    // NLL, quindi i loro punti cadono sulle stesse coordinate e il primo della
    // lista e coperto dagli altri. E un artefatto dei dati finti, non dell'app:
    // con i modelli veri i punti sono distinti.
    await page.locator('#c-scatter .c-dot').first().click({ force: true });
    const detail = await page.evaluate(() => ({
      hidden: document.getElementById('c-detail').hidden,
      text: document.getElementById('c-detail').textContent.replace(/\s+/g, ' ').trim(),
      bars: document.querySelectorAll('#c-detail .c-detail-bar').length,
    }));
    assert.equal(detail.hidden, false, 'il dettaglio non si apre');
    assert.ok(detail.text.includes('Scritto da: Pythia 70M (dati originali). Letto anche dal gemello deduplicato, per confronto.'), 'riga di chi ha scritto');
    assert.ok(detail.text.includes('perplessit\u00e0'), 'barre delle perplessit\u00e0');
    assert.equal(detail.bars, 2, `barre nel dettaglio: ${detail.bars}`);
    assert.ok(detail.text.includes('Rapporto 0,25: pi\u00f9 \u00e8 basso, pi\u00f9 il testo \u00e8 sospetto.'), 'riga del rapporto');
    assert.ok(detail.text.includes('\u2713 Trovato nelle impronte'), 'esito della verifica');

    const hot = await page.evaluate(() => {
      const dot = document.querySelector('#c-scatter .c-dot');
      dot.dispatchEvent(new Event('focus'));
      const index = dot.getAttribute('data-index');
      return {
        index,
        cell: document.querySelector(`#c-grid .c-cell[aria-label^="Testo ${Number(index) + 1},"]`)?.classList.contains('is-hot'),
        top: document.querySelector(`#c-top .c-top-item[data-index="${index}"]`)?.classList.contains('is-hot'),
      };
    });
    assert.equal(hot.cell, true, 'evidenziazione sincronizzata sulla griglia');
    assert.equal(hot.top, true, 'evidenziazione sincronizzata sui primi 10');

    await page.click('#c-table-toggle');
    const table = await page.evaluate(() => ({
      rows: document.querySelectorAll('#c-table-holder tbody tr').length,
      expanded: document.getElementById('c-table-toggle').getAttribute('aria-expanded'),
      bad: Array.from(document.querySelectorAll('#c-table-holder tbody td'))
        .map((cell) => cell.textContent.trim())
        .filter((text) => /NaN|Infinity|undefined/.test(text)),
    }));
    assert.equal(table.rows, 100, `righe della tabella: ${table.rows}`);
    assert.equal(table.expanded, 'true', 'pulsante della tabella con aria-expanded');
    assert.deepEqual(table.bad, [], `celle della tabella con valori non finiti: ${table.bad.join(' | ')}`);
    await page.click('#c-table-holder th:nth-of-type(5) button');
    const sorted = await page.evaluate(() => {
      const row = document.querySelector('#c-table-holder tbody tr');
      return {
        first: Array.from(row?.querySelectorAll('td') ?? [], (cell) => cell.textContent.trim()).join(' '),
      };
    });
    assert.match(sorted.first, /^1 Testo \d+/, `tabella ordinata per posizione: "${sorted.first}"`);

    for (const [width, height] of [[1366, 657], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(overflow.scrollWidth <= overflow.innerWidth + 1, `scorrimento orizzontale a ${width}`);
    }
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, 't16-risultato-dettaglio-1470x830.png') });
    report('T16 perch\u00e9 \u00e8 sospetto', `${data.dots} punti, ${data.rings} anelli, ${data.verifiedDots} verdi (= quadratini), dettaglio con chi ha scritto, due barre, rapporto e verifica, evidenziazione sincronizzata, tabella con ${table.rows} righe ordinabile, senza scorrimento orizzontale; screenshot del dettaglio a 1470\u00d7830`);
    await context.close();
  }

  /* ---- T17: clic sui quadratini del risultato (#223) ---- */
  {
    const { context, page } = await newSession(browser, config, { viewport: { width: 1470, height: 830 } });
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await runAndWait(page);
    const positions = [1, 6, 51];
    const seen = [];
    for (const position of positions) {
      await page.locator('#c-grid .c-cell').nth(position - 1).click();
      const detail = await page.evaluate(() => {
        const box = document.getElementById('c-detail');
        return {
          hidden: box.hidden,
          text: box.textContent.replace(/\s+/g, ' ').trim(),
          numbers: Array.from(box.querySelectorAll('.c-detail-bar .num')).map((node) => node.textContent.trim()),
        };
      });
      assert.equal(detail.hidden, false, `posizione ${position}: il dettaglio non si apre`);
      assert.equal(detail.numbers.length, 2, `posizione ${position}: barre delle perplessit\u00e0 (${detail.numbers.length})`);
      for (const number of detail.numbers) {
        assert.match(number, /^\d[\d.]*(,\d)?$/, `posizione ${position}: perplessit\u00e0 "${number}"`);
      }
      assert.match(detail.text, /Rapporto \d+(,\d+)?: /, `posizione ${position}: riga del rapporto mancante in "${detail.text}"`);
      assert.match(detail.text, /(\u2713 Trovato nelle impronte|\? Non trovato nelle impronte)/, `posizione ${position}: riga di verifica mancante`);
      seen.push(`${position}: ${detail.numbers.join(' / ')}`);
    }
    await page.screenshot({ path: join(SHOTS, 't17-dettaglio-cella-1470x830.png') });
    report(
      'T17 clic sui quadratini',
      `posizioni ${positions.join(', ')}: due perplessit\u00e0, rapporto e verifica (${seen.join(' \u00b7 ')})`
    );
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
    assert.equal(await page.locator('#c-grid .c-cell').count(), 38);
    assert.equal(await page.locator('#c-grid .c-cell.is-verified').count(), 10);
    report('T5 interrompi', 'Interrompi a 37/100: risultato parziale "Su 38 testi, 10 \u2026; 10 tra i 10 pi\u00f9 sospetti." con 38 celle ordinate e 10 \u2713');
    await context.close();
  }

  /* ---- T9: CA11 e CA12 ---- */
  {
    // Regola della C (docs/UX.md \u00a711 punto 2 e \u00a718, decisa in #224): la pagina
    // non scorre mai, in nessuno dei quattro passi; a risultato pronto pu\u00f2
    // scorrere solo l'area della vista, e il risultato si raggiunge scorrendo
    // quella. Il vecchio controllo dei \u00ab\u2265 8 px liberi sotto #c-result\u00bb
    // pretendeva che tutto stesse nello schermo anche a 1366\u00d7657 e 1280\u00d7600,
    // dove il risultato non ci sta pi\u00f9 (#181, #192).
    const measure = async (page, width, height) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return page.evaluate(() => {
        const view = document.getElementById('view-c');
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
          viewOverflow: Math.round(view.scrollHeight - view.clientHeight),
          viewOverflowY: getComputedStyle(view).overflowY,
          viewScrollTop: Math.round(view.scrollTop),
          innerWidth: window.innerWidth,
        };
      });
    };
    const { context, page } = await newSession(browser, config);
    routeFake(context);
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const notes = [];
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [width, height] of [[1366, 657], [1280, 600], [1470, 830]]) {
        const before = await measure(page, width, height);
        assert.ok(before.scrollWidth <= before.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) prima`);
        assert.equal(before.pageScrolls, false, `la pagina scorre a ${width}\u00d7${height} (${scheme}) prima`);
        await page.click('#c-run');
        await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent !== '0/100');
        const during = await measure(page, width, height);
        assert.ok(during.scrollWidth <= during.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) durante`);
        assert.equal(during.pageScrolls, false, `la pagina scorre durante (${width}\u00d7${height}, ${scheme})`);
        assert.equal(during.viewScrollTop, 0, `l'area della C e gia scorsa durante (${width}\u00d7${height}, ${scheme})`);
        await waitForResult(page);
        const after = await measure(page, width, height);
        assert.ok(after.scrollWidth <= after.clientWidth, `scorrimento orizzontale a ${width} (${scheme}) dopo`);
        assert.equal(after.pageScrolls, false, `la pagina scorre dopo (${width}\u00d7${height}, ${scheme})`);
        if (after.viewOverflow > 0) {
          assert.ok(
            ['auto', 'scroll'].includes(after.viewOverflowY),
            `a ${width}\u00d7${height} (${scheme}) scorre qualcosa che non e l'area della vista `
              + `(overflow-y: ${after.viewOverflowY})`
          );
        }
        const reached = await page.evaluate(() => {
          const view = document.getElementById('view-c');
          view.scrollTop = view.scrollHeight;
          const result = document.getElementById('c-result').getBoundingClientRect();
          const viewRect = view.getBoundingClientRect();
          return {
            resultBottom: Math.round(result.bottom),
            viewBottom: Math.round(viewRect.bottom),
          };
        });
        assert.ok(
          reached.resultBottom <= reached.viewBottom + 1,
          `il risultato non si raggiunge scorrendo la vista a ${width}\u00d7${height} (${scheme}): `
            + `fondo ${reached.resultBottom} contro ${reached.viewBottom}`
        );
        notes.push(`${scheme} ${width}\u00d7${height}: `
          + (after.viewOverflow > 0
            ? `vista che scorre di ${after.viewOverflow} px, risultato raggiunto`
            : 'tutto dentro lo schermo'));
        await page.goto(`${origin}/#c`);
        await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
      }
    }
    for (const width of [390, 412]) {
      const data = await measure(page, width, 844);
      assert.ok(data.scrollWidth <= data.innerWidth + 1, `scorrimento orizzontale a ${width}`);
      assert.equal(data.innerWidth, width, 'innerWidth');
      const cards = await page.evaluate(() => Array.from(document.querySelectorAll('#view-c .c-step')).map((card) => ({ text: card.textContent, truncated: card.scrollWidth > card.clientWidth + 1 })));
      assert.equal(await page.evaluate(() => !document.getElementById('c-result').hidden), true, `risultato chiuso a ${width}`);
      for (const card of cards) {
        assert.equal(card.truncated, false, `scheda troncata a ${width}: "${card.text}"`);
      }
      if (width === 390) {
        await page.screenshot({ path: join(SHOTS, 'risultato-iphone-13-390x844.png') });
      }
      notes.push(`${width} px: nessuno scorrimento orizzontale, schede dei passi intere`);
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
    await page.click('.view-tab[data-view="c"]');
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    let focused = null;
    for (let index = 0; index < 60 && focused !== 'c-run'; index += 1) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.id ?? '');
    }
    assert.equal(focused, 'c-run', 'Avvia non raggiungibile con Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#c-step-1 .c-step-count').textContent === '100/100', null, { timeout: 60000 });
    const summary = await waitForResult(page);
    const announcements = await page.evaluate(() => globalThis.__statusLog);
    assert.ok(announcements.length >= 4, `solo ${announcements.length} annunci`);
    assert.ok(announcements.some((text) => text.startsWith('Passo 1')));
    assert.ok(announcements.some((text) => text.startsWith('Passo 4')));
    const animations = await page.evaluate(() => document.getAnimations().length);
    assert.equal(animations, 0, 'animazioni con prefers-reduced-motion');
    assert.ok(summary.startsWith('Su 100 testi'), summary);
    const verifiedCount = await page.locator('#c-grid .c-cell.is-verified').count();
    assert.equal(verifiedCount, 12, 'verdi mancanti senza animazioni');
    const order = await page.evaluate(() => Array.from(document.querySelectorAll('#c-grid .c-cell'))
      .map((cell) => Number(cell.getAttribute('aria-label').match(/Testo (\d+)/)[1]) - 1));
    assert.deepEqual(order, expectedRankOrder(), 'riordino non immediato senza animazioni');
    let cellFocused = false;
    for (let index = 0; index < 150 && !cellFocused; index += 1) {
      await page.keyboard.press('Tab');
      cellFocused = await page.evaluate(() => document.activeElement?.classList?.contains('c-cell') ?? false);
    }
    assert.equal(cellFocused, true, 'quadratino non raggiungibile con Tab');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('c-detail').hidden);
    assert.ok((await page.textContent('#c-detail')).includes('Testo'), 'dettaglio non aperto con Invio');
    const svtCalls = await page.evaluate(() => globalThis.__svtCalls);
    assert.equal(svtCalls, 0, 'startViewTransition con reduced motion');
    const topItems = await page.locator('#c-top .c-top-item').count();
    assert.equal(topItems, 10, 'elenco alternativo dei primi 10 mancante');
    report('T10 accessibilit\u00e0', `Avvia raggiunto con Tab e attivato con Invio; ${announcements.length} annunci aria-live; 0 animazioni con prefers-reduced-motion (getAnimations vuoto, 100 quadratini pieni, 12 \u2713, riordino immediato); quadratino raggiunto con Tab e aperto con Invio; elenco alternativo con 10 voci`);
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
    await runAndWait(page);
    const hosts = {};
    for (const url of requests) {
      hosts[url.hostname] = (hosts[url.hostname] ?? 0) + 1;
    }
    const allowed = new Set(['127.0.0.1', 'cdn.jsdelivr.net', 'huggingface.co', 'hf.co']);
    for (const host of Object.keys(hosts)) {
      assert.ok(allowed.has(host) || /\.hf\.co$/.test(host), `host non consentito: ${host}`);
    }
    assert.ok(requests.some((url) => url.pathname.includes('fingerprints/memorized-70m.bin')), 'manca il .bin delle impronte');
    const summary = Object.entries(hosts).map(([host, count]) => `${host} ${count}`).join(', ');
    report('T11 rete', `richieste solo verso origini consentite: ${summary}`);
    await context.close();
  }

  /* ---- T14: visualizzazione reale con il modello finto bloccante (#184) ---- */
  {
    const appSource = await readFile(new URL('../../site/app.js', import.meta.url), 'utf-8');
    assert.ok(!appSource.includes('C_VERIFY_PACE_MS'), 'C_VERIFY_PACE_MS ancora presente in app.js');
    const blockingConfig = { ...config, blockingGenMs: 40, nllDelayMs: 25 };
    const { context, page } = await newSession(browser, blockingConfig);
    routeFake(context);
    await page.addInitScript(() => {
      globalThis.__cVerifyBlockMs = 4;
      const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = (algorithm, data) => {
        const wait = globalThis.__cVerifyBlockMs ?? 0;
        if (wait > 0) {
          const end = performance.now() + wait;
          while (performance.now() < end) {}
        }
        return originalDigest(algorithm, data);
      };
    });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const seen = { c1: new Set(), written: new Set(), origLit: new Set(), dedupLit: new Set(), c3: new Set(), step3: [], loading: false };
    const poll = setInterval(async () => {
      try {
        const s = await page.evaluate(() => ({
          step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
          c1: Number(document.querySelector('#c-step-1 .c-step-count').textContent.split('/')[0]),
          c2: Number(document.querySelector('#c-step-2 .c-step-count').textContent.split('/')[0]),
          c3: Number(document.querySelector('#c-step-3 .c-step-count').textContent.split('/')[0]),
          written: document.querySelectorAll('#c-grid .c-cell.is-written').length,
          origLit: document.querySelectorAll('#c-grid .c-half.c-orig.lit').length,
          dedupLit: document.querySelectorAll('#c-grid .c-half.c-dedup.lit').length,
          lit: document.querySelectorAll('#c-grid .c-cell.is-verified, #c-grid .c-cell.is-checked').length,
          labels: document.getElementById('c-live-labels').textContent,
        }));
        if (s.step === '1 Genera') {
          seen.c1.add(s.c1);
          seen.written.add(s.written);
        } else if (s.step === '2 Ordina') {
          seen.origLit.add(s.origLit);
          seen.dedupLit.add(s.dedupLit);
          if (s.labels.includes('caricamento')) {
            seen.loading = true;
          }
        } else if (s.step === '3 Verifica') {
          seen.c3.add(s.c3);
          seen.step3.push({ lit: s.lit, c3: s.c3 });
        }
      } catch {
        // pagina chiusa
      }
    }, 50);
    await page.click('#c-run');
    const summary = await waitForResult(page, 180000);
    clearInterval(poll);
    assert.ok(summary.startsWith('Su 100 testi'), summary);
    const intermediates = (set) => Array.from(set).filter((value) => value >= 1 && value <= 99);
    assert.ok(intermediates(seen.c1).length >= 20, `solo ${intermediates(seen.c1).length} valori intermedi del contatore al passo 1`);
    assert.ok(intermediates(seen.written).length >= 20, `solo ${intermediates(seen.written).length} valori intermedi di celle piene al passo 1`);
    assert.ok(intermediates(seen.origLit).length >= 20, `solo ${intermediates(seen.origLit).length} valori intermedi di met\u00e0 originali al passo 2`);
    assert.ok(intermediates(seen.dedupLit).length >= 20, `solo ${intermediates(seen.dedupLit).length} valori intermedi di met\u00e0 deduplicate al passo 2`);
    assert.ok(seen.loading, 'etichetta caricamento del gemello mai vista');
    assert.ok(intermediates(seen.c3).length >= 10, `solo ${intermediates(seen.c3).length} valori intermedi al passo 3`);
    for (const sample of seen.step3) {
      assert.ok(Math.abs(sample.lit - sample.c3) <= 1, `quadratini accesi (${sample.lit}) diversi dalle verifiche completate (${sample.c3})`);
    }
    await page.evaluate(() => { globalThis.__cVerifyBlockMs = 0; });
    await page.waitForFunction(() => !document.getElementById('c-run').disabled);
    await page.click('#c-run');
    let step3Start = 0;
    let step3End = 0;
    for (;;) {
      const step = await page.evaluate(() => document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '');
      if (step === '3 Verifica') {
        if (step3Start === 0) {
          step3Start = Date.now();
        }
      } else if (step3Start > 0 && step === '4 Risultato') {
        step3End = Date.now();
        break;
      }
      await page.waitForTimeout(25);
    }
    const step3Ms = step3End - step3Start;
    assert.ok(step3Ms < 3000, `passo 3 con verify istantanea: ${step3Ms} ms, ritmo artificiale`);
    await context.close();
    report('T14 bloccante', `modello finto bloccante (40 ms sincroni per testo): ${intermediates(seen.c1).length} valori intermedi del contatore e ${intermediates(seen.written).length} di celle piene al passo 1, ${intermediates(seen.origLit).length} met\u00e0 originali e ${intermediates(seen.dedupLit).length} deduplicate al passo 2, etichetta \u00abcaricamento\u2026\u00bb vista, ${intermediates(seen.c3).length} valori intermedi al passo 3 sempre uguali alle verifiche completate, passo 3 senza attese: ${step3Ms} ms`);
  }

  /* ---- T15: tre esecuzioni di fila sulla stessa pagina (#184) ---- */
  {
    const blockingConfig = { ...config, blockingGenMs: 40, nllDelayMs: 20 };
    const { context, page } = await newSession(browser, blockingConfig);
    routeFake(context);
    await page.addInitScript(() => {
      globalThis.__cVerifyBlockMs = 2;
      const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = (algorithm, data) => {
        const wait = globalThis.__cVerifyBlockMs ?? 0;
        if (wait > 0) {
          const end = performance.now() + wait;
          while (performance.now() < end) {}
        }
        return originalDigest(algorithm, data);
      };
    });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    const runs = [];
    for (let run = 1; run <= 3; run += 1) {
      if (run > 1) {
        await page.waitForFunction(() => !document.getElementById('c-run').disabled);
        const leftover = await page.evaluate(() => ({
          transforms: Array.from(document.querySelectorAll('#c-grid .c-cell')).filter((cell) => cell.style.transform).length,
          animations: document.getElementById('view-c').getAnimations({ subtree: true }).length,
        }));
        assert.equal(leftover.transforms, 0, `transform residuo prima della ${run}\u00aa esecuzione`);
        assert.equal(leftover.animations, 0, `animazioni residue prima della ${run}\u00aa esecuzione`);
      }
      // Clic e lettura nello stesso evaluate: fra due chiamate separate il finto
      // genera piu testi di quanti `page.evaluate` ne legga, e il contatore
      // risulta gia a 3/100 alla seconda esecuzione. L'azzeramento di `runC` e
      // sincrono fino al primo await, quindi qui si legge lo stato di partenza.
      const startState = await page.evaluate(() => {
        document.getElementById('c-run').click();
        return {
          cells: document.querySelectorAll('#c-grid .c-cell').length,
          order: Array.from(document.querySelectorAll('#c-grid .c-cell'))
            .map((cell) => Number(cell.getAttribute('title').match(/Testo (\d+)/)[1]) - 1),
          count: document.getElementById('c-live-count').textContent,
          step1: document.querySelector('#c-step-1 .c-step-count').textContent,
        };
      });
      if (run > 1) {
        assert.equal(startState.cells, 100, `celle alla ${run}\u00aa esecuzione`);
        assert.deepEqual(startState.order, Array.from({ length: 100 }, (_, index) => index), `ordine naturale alla ${run}\u00aa esecuzione`);
        assert.equal(startState.count, '0/100', `contatore vivo alla ${run}\u00aa esecuzione: ${startState.count}`);
        assert.equal(startState.step1, '0/100', `contatore del passo 1 alla ${run}\u00aa esecuzione`);
      }
      const seen = { c1: new Set(), written: new Set(), origLit: new Set(), dedupLit: new Set(), c3: new Set(), step3: [] };
      const poll = setInterval(async () => {
        try {
          const s = await page.evaluate(() => ({
            step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
            c1: Number(document.querySelector('#c-step-1 .c-step-count').textContent.split('/')[0]),
            origLit: document.querySelectorAll('#c-grid .c-half.c-orig.lit').length,
            dedupLit: document.querySelectorAll('#c-grid .c-half.c-dedup.lit').length,
            c3: Number(document.querySelector('#c-step-3 .c-step-count').textContent.split('/')[0]),
            lit: document.querySelectorAll('#c-grid .c-cell.is-verified, #c-grid .c-cell.is-checked').length,
            written: document.querySelectorAll('#c-grid .c-cell.is-written').length,
          }));
          if (s.step === '1 Genera') {
            seen.c1.add(s.c1);
            seen.written.add(s.written);
          } else if (s.step === '2 Ordina') {
            seen.origLit.add(s.origLit);
            seen.dedupLit.add(s.dedupLit);
          } else if (s.step === '3 Verifica') {
            seen.c3.add(s.c3);
            seen.step3.push({ lit: s.lit, c3: s.c3 });
          }
        } catch {
          // pagina chiusa
        }
      }, 50);
      const summary = await waitForResult(page, 180000);
      clearInterval(poll);
      const intermediates = (set) => Array.from(set).filter((value) => value >= 1 && value <= 99);
      assert.ok(summary.startsWith('Su 100 testi'), summary);
      assert.ok(intermediates(seen.c1).length >= 20, `esecuzione ${run}: solo ${intermediates(seen.c1).length} valori intermedi del contatore al passo 1`);
      assert.ok(intermediates(seen.written).length >= 20, `esecuzione ${run}: solo ${intermediates(seen.written).length} valori intermedi di celle piene al passo 1`);
      assert.ok(intermediates(seen.origLit).length >= 20, `esecuzione ${run}: met\u00e0 originali al passo 2`);
      assert.ok(intermediates(seen.dedupLit).length >= 20, `esecuzione ${run}: met\u00e0 deduplicate al passo 2`);
      assert.ok(intermediates(seen.c3).length >= 10, `esecuzione ${run}: valori intermedi al passo 3`);
      for (const sample of seen.step3) {
        assert.ok(Math.abs(sample.lit - sample.c3) <= 1, `esecuzione ${run}: quadratini accesi diversi dalle verifiche completate`);
      }
      runs.push({ run, step1: intermediates(seen.c1).length, orig: intermediates(seen.origLit).length, dedup: intermediates(seen.dedupLit).length, step3: intermediates(seen.c3).length });
    }
    report('T15 avvii ripetuti', runs.map((r) => `${r.run}\u00aa: passo 1 ${r.step1} valori intermedi, passo 2 ${r.orig}/${r.dedup} met\u00e0, passo 3 ${r.step3} valori`).join('; '));
    await context.close();
  }

  /* ---- T12: console ---- */
  if (consoleErrors.length > 0) {
    console.error('errori in console:', consoleErrors);
  }
  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('T12 console', `nessun errore in console e nessuna pageerror in ${results.length + 1} scenari`);

  console.log(`\n${results.length + 1} scenari verdi, 0 errori.`);
}

runMain(main);
