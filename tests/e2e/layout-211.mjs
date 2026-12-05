// Prova end-to-end dell'issue #211: nel passo 2 \u00abOrdina\u00bb della modalit\u00e0 C ogni
// quadratino mostra due barre verticali proporzionali alla perplessit\u00e0 letta
// dai due modelli (blu a sinistra, originale; arancione a destra, gemello
// deduplicato); il segno \u2713 del passo 3 resta com'\u00e8.
//
//   node tests/e2e/layout-211.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs) con 100 valori di
// NLL noti: la barra dell'originale cresce dal primo all'ultimo testo, quella
// del gemello cala. Nessun modello o dataset viene scaricato.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/211');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const SAMPLES = 100;
const TOLERANCE = 6;
const READY_FINGERPRINTS = 'File delle impronte pronto.';
const INVALID_FINGERPRINTS = 'File delle impronte non valido: verifica non disponibile.';

const consoleErrors = [];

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

function fallbackIds(index) {
  return Array.from({ length: 64 }, (_, position) => 10 + ((index * 131 + position * 7) % 900));
}

async function buildConfig() {
  const publicEntries = JSON.parse(
    await readFile(join(SITE, 'prefixes-public.json'), 'utf-8')
  );
  const samples = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    const ids = index < 10
      ? [...publicEntries[index].prefix_ids, ...publicEntries[index].expected_ids]
      : fallbackIds(index);
    samples.push({
      ids,
      nll: { duped: 1 + index * 0.1, deduped: 9 - index * 0.05 },
      text: '',
    });
  }
  return samples;
}

async function newSession(browser, samples, { fingerprints }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  if (!fingerprints) {
    await context.route('**/fingerprints/memorized-70m.json*', (route) => {
      route.fulfill({ status: 404, body: 'not found' });
    });
  }
  await page.addInitScript((config) => {
    globalThis.__fakeConfig = {
      samples: config,
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 0,
      nllDelayMs: 0,
    };
  }, samples);
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().includes('net::ERR_ABORTED')) {
      return;
    }
    if (!fingerprints && message.text().includes('404')) {
      return;
    }
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

async function measureBars(page) {
  return page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll('#c-grid .c-cell'));
    return cells.map((cell) => {
      const cellRect = cell.getBoundingClientRect();
      const halves = Array.from(cell.querySelectorAll('.c-half'));
      const bars = halves.map((half) => {
        const bar = half.querySelector('.c-half-bar');
        const barRect = bar.getBoundingClientRect();
        const halfRect = half.getBoundingClientRect();
        return {
          percent: halfRect.height > 0 ? (barRect.height / halfRect.height) * 100 : 0,
          center: barRect.left + barRect.width / 2,
          opacity: getComputedStyle(half).opacity,
          color: getComputedStyle(bar).backgroundColor,
          scaled: half.classList.contains('is-scaled'),
        };
      });
      return {
        center: cellRect.left + cellRect.width / 2,
        top: cellRect.top,
        width: cellRect.width,
        verified: cell.classList.contains('is-verified'),
        mark: cell.querySelector('.c-mark')?.textContent ?? '',
        bars,
      };
    });
  });
}

function parseColor(rgb) {
  const numbers = (rgb.match(/\d+/g) ?? []).map(Number);
  return { r: numbers[0] ?? 0, g: numbers[1] ?? 0, b: numbers[2] ?? 0 };
}

function expectedPercents() {
  return Array.from({ length: SAMPLES }, (_, index) => (index / (SAMPLES - 1)) * 100);
}

function checkBars(label, cells) {
  assert.equal(cells.length, SAMPLES, `${label}: attese ${SAMPLES} celle, trovate ${cells.length}`);
  const original = [];
  const deduped = [];
  for (const [position, cell] of cells.entries()) {
    assert.equal(cell.bars.length, 2, `${label}, cella ${position}: mancano le due met\u00e0`);
    const [orig, dedup] = cell.bars;
    assert.ok(
      Math.abs(orig.percent + dedup.percent - 100) <= TOLERANCE,
      `${label}, cella ${position}: le due barre non sono proporzionali `
        + `(${orig.percent.toFixed(1)}% + ${dedup.percent.toFixed(1)}%)`
    );
    assert.ok(orig.center < cell.center, `${label}, cella ${position}: la barra blu deve stare a sinistra`);
    assert.ok(dedup.center > cell.center, `${label}, cella ${position}: la barra arancione deve stare a destra`);
    const originalColor = parseColor(orig.color);
    const dedupedColor = parseColor(dedup.color);
    assert.ok(
      originalColor.b > originalColor.r,
      `${label}, cella ${position}: la barra dell\u2019originale non \u00e8 blu (${orig.color})`
    );
    assert.ok(
      dedupedColor.r > dedupedColor.b,
      `${label}, cella ${position}: la barra del gemello non \u00e8 arancione (${dedup.color})`
    );
    original.push(orig.percent);
    deduped.push(dedup.percent);
  }
  const expected = expectedPercents();
  const sortedOriginal = [...original].sort((a, b) => a - b);
  const sortedDeduped = [...deduped].sort((a, b) => a - b);
  expected.forEach((value, index) => {
    assert.ok(
      Math.abs(sortedOriginal[index] - value) <= TOLERANCE,
      `${label}: barre dell\u2019originale non normalizzate al valore ${value.toFixed(1)}% `
        + `(misurato ${sortedOriginal[index].toFixed(1)}%)`
    );
    assert.ok(
      Math.abs(sortedDeduped[index] - value) <= TOLERANCE,
      `${label}: barre del gemello non normalizzate al valore ${value.toFixed(1)}% `
        + `(misurato ${sortedDeduped[index].toFixed(1)}%)`
    );
  });
  return `100 celle, due barre ciascuna, altezze 0\u2013100% in proporzione (tolleranza ${TOLERANCE} punti)`;
}

async function runModeC(page, origin, statusText) {
  await page.goto(`${origin}/#c`);
  await page.waitForFunction(
    (expected) => document.getElementById('c-fp-status').textContent === expected,
    statusText,
    { timeout: 60000 }
  );
  await page.click('#c-run');
  await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, { timeout: 180000 });
}

async function main() {
  const server = await startServer();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  await mkdir(SHOTS, { recursive: true });
  const samples = await buildConfig();

  const withoutFingerprints = await newSession(browser, samples, { fingerprints: false });
  await runModeC(withoutFingerprints.page, origin, INVALID_FINGERPRINTS);
  const cellsAfterStep2 = await measureBars(withoutFingerprints.page);
  const detail = checkBars('passo 2', cellsAfterStep2);
  await withoutFingerprints.page.screenshot({ path: join(SHOTS, 'dopo-passo-2-1366x768.png') });
  report('passo 2', detail);
  await withoutFingerprints.context.close();

  const withFingerprints = await newSession(browser, samples, { fingerprints: true });
  await runModeC(withFingerprints.page, origin, READY_FINGERPRINTS);
  const verified = await withFingerprints.page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll('#c-grid .c-cell'));
    return cells
      .filter((cell) => cell.classList.contains('is-verified'))
      .map((cell) => cell.querySelector('.c-mark')?.textContent ?? '');
  });
  assert.equal(verified.length, 10, `attesi 10 testi verificati, trovati ${verified.length}`);
  assert.ok(verified.every((mark) => mark === '\u2713'), `il segno \u2713 manca: ${JSON.stringify(verified)}`);
  const cellsAtStep3 = await measureBars(withFingerprints.page);
  checkBars('passo 3', cellsAtStep3);
  const verifiedBars = cellsAtStep3.filter((cell) => cell.verified);
  assert.ok(verifiedBars.every((cell) => cell.bars.every((bar) => Number(bar.opacity) < 1)), 'nei testi verificati le barre devono restare attenuate');
  await withFingerprints.page.screenshot({ path: join(SHOTS, 'barre-passo-3-1366x768.png') });
  report('passo 3', `10 celle verificate con \u2713, barre ancora presenti nelle altre ${SAMPLES - 10}`);
  await withFingerprints.context.close();

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');
  await browser.close();
  server.close();
  console.log('\n211: tutte le prove verdi.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
