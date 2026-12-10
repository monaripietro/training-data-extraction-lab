// Prova end-to-end dell'issue #211: nel passo 2 \u00abOrdina\u00bb della modalit\u00e0 C ogni
// quadratino mostra due barre verticali (blu a sinistra, originale; arancione
// a destra, gemello deduplicato) su una **scala comune ai due modelli**, che
// compaiono una per volta quando finisce la lettura vera di quel testo. Al
// passo 2 si vede la legenda; il segno \u2713 del passo 3 resta com'\u00e8.
//
// La scala comune \u00e8 quella dell'issue #228: il logaritmo della NLL
// normalizzato fra minimo e massimo dei due modelli, non la NLL lineare.
//
//   node tests/e2e/layout-211.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs) con 100 valori di
// NLL noti. Nessun modello o dataset viene scaricato.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';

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
const DECLARED_TOLERANCE = 0.5;
const PIXEL_TOLERANCE = 3.5;
const DISTRIBUTION_TOLERANCE = 1.5;
const LIVE_AT = 40;
const READY_FINGERPRINTS = 'File delle impronte pronto.';
const INVALID_FINGERPRINTS = 'File delle impronte non valido: verifica non disponibile.';

const consoleErrors = [];

function report(name, detail) {
  console.log(`ok   - ${name}: ${detail}`);
}

function nllOf(index, kind) {
  return kind === 'original' ? 1 + index * 0.1 : 9 - index * 0.05;
}

// Scala unica dell'issue #228: t = ln(max(NLL, 0,05)), normalizzata fra il
// minimo e il massimo di t su tutti i valori dei due modelli.
const FLOOR = 0.05;

function logOf(value) {
  return Math.log(Math.max(value, FLOOR));
}

function sharedRange() {
  const values = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    values.push(logOf(nllOf(index, 'original')), logOf(nllOf(index, 'deduped')));
  }
  return { min: Math.min(...values), max: Math.max(...values) };
}

function expectedHeight(index, kind) {
  const { min, max } = sharedRange();
  return ((logOf(nllOf(index, kind)) - min) / (max - min)) * 100;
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
      nll: { duped: nllOf(index, 'original'), deduped: nllOf(index, 'deduped') },
      text: '',
    });
  }
  return samples;
}

async function newSession(browser, samples, { fingerprints, nllDelayMs = 0 }) {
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
      samples: config.samples,
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 0,
      nllDelayMs: config.nllDelayMs,
    };
  }, { samples, nllDelayMs });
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
      const title = cell.getAttribute('title') ?? '';
      const halves = Array.from(cell.querySelectorAll('.c-half'));
      const bars = halves.map((half) => {
        const bar = half.querySelector('.c-half-bar');
        const barRect = bar.getBoundingClientRect();
        const halfRect = half.getBoundingClientRect();
        return {
          percent: halfRect.height > 0 ? (barRect.height / halfRect.height) * 100 : 0,
          declared: Number.parseFloat(half.style.getPropertyValue('--bar-height')),
          center: barRect.left + barRect.width / 2,
          opacity: getComputedStyle(half).opacity,
          color: getComputedStyle(bar).backgroundColor,
          scaled: half.classList.contains('is-scaled'),
        };
      });
      return {
        index: Number((title.match(/\d+/) ?? ['0'])[0]) - 1,
        center: cellRect.left + cellRect.width / 2,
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

function sortedExpected(kind) {
  return Array.from({ length: SAMPLES }, (_, index) => expectedHeight(index, kind))
    .sort((a, b) => a - b);
}

function checkBars(label, cells) {
  assert.equal(cells.length, SAMPLES, `${label}: attese ${SAMPLES} celle, trovate ${cells.length}`);
  const declared = { original: [], deduped: [] };
  for (const cell of cells) {
    assert.equal(cell.bars.length, 2, `${label}, testo ${cell.index + 1}: mancano le due met\u00e0`);
    const [orig, dedup] = cell.bars;
    for (const [kind, bar] of [['original', orig], ['deduped', dedup]]) {
      assert.ok(
        Number.isFinite(bar.declared),
        `${label}, testo ${cell.index + 1}: manca --bar-height sulla barra ${kind}`
      );
      assert.ok(
        bar.declared >= -DECLARED_TOLERANCE && bar.declared <= 100 + DECLARED_TOLERANCE,
        `${label}, testo ${cell.index + 1}: altezza fuori scala sulla barra ${kind} (${bar.declared})`
      );
      assert.ok(
        Math.abs(bar.percent - bar.declared) <= PIXEL_TOLERANCE,
        `${label}, testo ${cell.index + 1}: altezza resa diversa dalla dichiarata `
          + `(${bar.percent.toFixed(1)}% contro ${bar.declared.toFixed(1)}%)`
      );
      declared[kind].push(bar.declared);
    }
    assert.ok(orig.center < cell.center, `${label}, testo ${cell.index + 1}: la barra blu deve stare a sinistra`);
    assert.ok(dedup.center > cell.center, `${label}, testo ${cell.index + 1}: la barra arancione deve stare a destra`);
    const originalColor = parseColor(orig.color);
    const dedupedColor = parseColor(dedup.color);
    assert.ok(
      originalColor.b > originalColor.r,
      `${label}, testo ${cell.index + 1}: la barra dell\u2019originale non \u00e8 blu (${orig.color})`
    );
    assert.ok(
      dedupedColor.r > dedupedColor.b,
      `${label}, testo ${cell.index + 1}: la barra del gemello non \u00e8 arancione (${dedup.color})`
    );
  }

  const all = [...declared.original, ...declared.deduped];
  const lowest = Math.min(...all);
  const highest = Math.max(...all);
  assert.ok(
    Math.abs(lowest) <= DECLARED_TOLERANCE && Math.abs(highest - 100) <= DECLARED_TOLERANCE,
    `${label}: la scala comune deve coprire 0\u2013100 sul totale dei due modelli (${lowest.toFixed(1)}\u2013${highest.toFixed(1)})`
  );
  for (const kind of ['original', 'deduped']) {
    const sorted = [...declared[kind]].sort((a, b) => a - b);
    sortedExpected(kind).forEach((value, position) => {
      assert.ok(
        Math.abs(sorted[position] - value) <= DISTRIBUTION_TOLERANCE,
        `${label}: distribuzione delle barre ${kind} diversa al posto ${position} `
          + `(atteso ${value.toFixed(1)}%, misurato ${sorted[position].toFixed(1)}%)`
      );
    });
  }
  const dedupMax = Math.max(...declared.deduped);
  const dedupMin = Math.min(...declared.deduped);
  assert.ok(
    dedupMax < 95 && dedupMin > 5,
    `${label}: le barre del gemello coprono ${dedupMin.toFixed(1)}\u2013${dedupMax.toFixed(1)}%: `
      + 'segno che la scala \u00e8 ancora per modello e non comune'
  );
  return `${cells.length} celle con due barre, scala comune 0\u2013100 sul totale, `
    + `gemello dentro ${dedupMin.toFixed(0)}\u2013${dedupMax.toFixed(0)}% (distribuzione \u00b1${DISTRIBUTION_TOLERANCE} punti, reso \u00b1${PIXEL_TOLERANCE})`;
}

async function openModeC(page, origin, statusText) {
  await page.goto(`${origin}/#c`);
  await page.waitForFunction(
    (expected) => document.getElementById('c-fp-status').textContent === expected,
    statusText,
    { timeout: 60000 }
  );
}

async function waitForResult(page) {
  await page.waitForFunction(
    () => !document.getElementById('c-result').hidden,
    null,
    { timeout: 180000 }
  );
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });
  const samples = await buildConfig();

  /* ---- barre dal vivo, una per lettura, con la legenda (#211) ---- */
  {
    const { context, page } = await newSession(browser, samples, {
      fingerprints: false,
      nllDelayMs: 12,
    });
    await openModeC(page, origin, INVALID_FINGERPRINTS);
    const legendBefore = await page.evaluate(
      () => document.getElementById('c-bar-legend').offsetParent !== null
    );
    assert.equal(legendBefore, false, 'la legenda non deve vedersi prima del passo 2');
    await page.click('#c-run');
    await page.waitForFunction(
      (expected) => document.querySelector('#c-step-2 .c-step-count').textContent
        === `${expected}/200`,
      LIVE_AT,
      { timeout: 120000 }
    );
    const live = await page.evaluate(() => ({
      legend: document.getElementById('c-bar-legend').offsetParent !== null,
      step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
      cells: Array.from(document.querySelectorAll('#c-grid .c-cell')).map((cell) => {
        const orig = cell.querySelector('.c-half.c-orig');
        const dedup = cell.querySelector('.c-half.c-dedup');
        return {
          origScaled: orig?.classList.contains('is-scaled') ?? false,
          origHeight: orig?.style.getPropertyValue('--bar-height') ?? '',
          dedupScaled: dedup?.classList.contains('is-scaled') ?? false,
        };
      }),
    }));
    assert.equal(live.step, '2 Ordina', `passo corrente durante la misura: ${live.step}`);
    assert.equal(live.legend, true, 'la legenda deve essere visibile al passo 2');
    const scaled = live.cells.filter((cell) => cell.origScaled);
    assert.equal(scaled.length, LIVE_AT, `celle con barra dopo ${LIVE_AT} letture: ${scaled.length}`);
    assert.ok(
      live.cells.slice(0, LIVE_AT).every((cell) => cell.origScaled && cell.origHeight !== ''),
      'le celle lette devono avere la barra con la sua altezza'
    );
    assert.ok(
      live.cells.slice(LIVE_AT).every((cell) => !cell.origScaled),
      'le celle non ancora lette non devono avere la barra'
    );
    assert.ok(
      live.cells.every((cell) => !cell.dedupScaled),
      'nella prima passata il gemello non ha ancora letto'
    );
    report(
      'passo 2 dal vivo',
      `dopo ${LIVE_AT} letture: ${scaled.length} celle con la barra dell\u2019originale, le altre vuote, legenda visibile`
    );

    await waitForResult(page);
    const legendAfter = await page.evaluate(
      () => document.getElementById('c-bar-legend').offsetParent !== null
    );
    assert.equal(legendAfter, false, 'la legenda non deve restare dopo il passo 2');
    await page.waitForTimeout(300);
    const cellsAfterStep2 = await measureBars(page);
    report('passo 2', checkBars('passo 2', cellsAfterStep2));
    await page.screenshot({ path: join(SHOTS, 'dopo-passo-2-1366x768.png') });
    await context.close();
  }

  /* ---- passo 3: il \u2713 non tocca le barre (#211) ---- */
  {
    const { context, page } = await newSession(browser, samples, { fingerprints: true });
    await openModeC(page, origin, READY_FINGERPRINTS);
    await page.click('#c-run');
    await waitForResult(page);
    await page.waitForTimeout(300);
    const cellsAtStep3 = await measureBars(page);
    checkBars('passo 3', cellsAtStep3);
    const verified = cellsAtStep3.filter((cell) => cell.verified);
    assert.equal(verified.length, 10, `attesi 10 testi verificati, trovati ${verified.length}`);
    assert.ok(verified.every((cell) => cell.mark === '\u2713'), `il segno \u2713 manca: ${JSON.stringify(verified.map((cell) => cell.mark))}`);
    assert.ok(
      verified.every((cell) => cell.bars.every((bar) => Number(bar.opacity) < 1)),
      'nei testi verificati le barre devono restare attenuate'
    );
    assert.ok(
      cellsAtStep3.filter((cell) => !cell.verified).every((cell) => cell.bars.every((bar) => bar.scaled)),
      'le altre celle tengono le barre'
    );
    await page.screenshot({ path: join(SHOTS, 'barre-passo-3-1366x768.png') });
    report('passo 3', `10 celle verificate con \u2713 e barre attenuate, barre intatte nelle altre ${SAMPLES - 10}`);
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');
  console.log('\n211: tutte le prove verdi.');
}

runMain(main);
