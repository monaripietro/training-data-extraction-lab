// Prova end-to-end dell'issue #228: grafico, striscia e riquadro del dettaglio
// della modalita C usano **una sola scala**, il logaritmo della NLL
// normalizzato fra minimo e massimo dei due modelli. Qui si misurano i
// requisiti 2, 3, 4 e 5 dell'issue:
//
//   2. il grafico ha la diagonale, la retta della soglia dei 10 piu sospetti
//      (con la sua scritta) e 3-5 tacche per asse etichettate in perplessita:
//      i dieci punti cerchiati stanno sotto la soglia o sulla soglia;
//   3. con 95 testi a NLL fra 1 e 3 e 5 testi a NLL 9 sul gemello, i 95 punti
//      normali occupano almeno il 40% della larghezza e dell'altezza utili, e
//      nella striscia l'altezza mediana delle barre sta fra il 20% e l'80%;
//   4. cliccando la cella in posizione 3, ogni barra del dettaglio e larga
//      quanto la barra del quadratino e alta (+-3 punti) e ha il colore del
//      quadratino (--run l'originale, --warn il gemello), in tema chiaro e
//      scuro; i numeri restano perplessita;
//   5. a 390x844, dopo il clic sulla cella in posizione 3, #c-detail sta dentro
//      la finestra; a 1366x768 e 1470x830 ogni .c-top-item e alto quanto il
//      primo (+-1 px) e nessuna voce va a capo.
//
//   node tests/e2e/layout-228.mjs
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
import { formatPpl } from '../../site/lib/suspicion.js';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/228');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const SAMPLES = 100;
// Requisito 3: 95 testi normali e 5 estremi sul gemello.
const NORMAL = 95;
const NORMAL_MIN = 1;
const NORMAL_MAX = 3;
const OUTLIER_NLL = 9;

const SPREAD_MIN = 40;
const MEDIAN_MIN = 20;
const MEDIAN_MAX = 80;
const BAR_TOLERANCE = 3;
const LINE_TOLERANCE = 1;
const HEIGHT_TOLERANCE = 1;
const SINGLE_LINE_MAX = 30;

const INVALID_FINGERPRINTS = 'File delle impronte non valido: verifica non disponibile.';
const THRESHOLD_LABEL = 'soglia dei 10 pi\u00f9 sospetti';

const consoleErrors = [];

function report(name, detail) {
  console.log(`ok   - ${name}: ${detail}`);
}

// NLL dei due modelli per il testo i-esimo: i primi 95 fra 1 e 3, gli ultimi 5
// con il gemello a 9 (i punti che allargavano l'intervallo).
function sampleNll(index) {
  if (index >= NORMAL) {
    return { duped: 1.5, deduped: OUTLIER_NLL };
  }
  const step = (NORMAL_MAX - NORMAL_MIN) / (NORMAL - 1);
  return {
    duped: NORMAL_MIN + index * step,
    deduped: NORMAL_MIN + ((index * 37) % NORMAL) * step,
  };
}

function fallbackIds(index) {
  return Array.from({ length: 64 }, (_, position) => 10 + ((index * 131 + position * 7) % 900));
}

function buildConfig() {
  const samples = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    samples.push({ ids: fallbackIds(index), nll: sampleNll(index), text: '' });
  }
  return {
    samples,
    defaultNll: { duped: 8, deduped: 8 },
    genDelayMs: 1,
    nllDelayMs: 0,
    streamDelayMs: 0,
  };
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

async function newSession(browser, config, options) {
  const context = await browser.newContext({
    viewport: options.viewport,
    colorScheme: options.colorScheme ?? 'light',
  });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  await context.route('**/fingerprints/memorized-70m.json*', (route) => {
    route.fulfill({ status: 404, body: 'not found' });
  });
  await page.addInitScript((fakeConfig) => {
    globalThis.__fakeConfig = fakeConfig;
  }, config);
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().includes('net::ERR_ABORTED')) {
      return;
    }
    if (message.text().includes('404')) {
      return;
    }
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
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

async function measureChart(page) {
  return page.evaluate(() => {
    const diagonal = document.querySelector('#c-scatter .c-scatter-diagonal');
    const threshold = document.querySelector('#c-scatter .c-scatter-threshold');
    const number = (node, name) => Number(node.getAttribute(name));
    return {
      box: {
        left: number(diagonal, 'x1'),
        bottom: number(diagonal, 'y1'),
        right: number(diagonal, 'x2'),
        top: number(diagonal, 'y2'),
      },
      dots: Array.from(document.querySelectorAll('#c-scatter .c-dot')).map((group) => {
        const core = group.querySelector('.c-dot-core');
        return {
          index: Number(group.getAttribute('data-index')),
          ring: group.classList.contains('is-ring'),
          cx: number(core, 'cx'),
          cy: number(core, 'cy'),
        };
      }),
      threshold: threshold
        ? {
          x1: number(threshold, 'x1'),
          y1: number(threshold, 'y1'),
          x2: number(threshold, 'x2'),
          y2: number(threshold, 'y2'),
        }
        : null,
      thresholdLabel: document.querySelector('#c-scatter .c-scatter-threshold-label')?.textContent ?? '',
      tickLabels: Array.from(document.querySelectorAll('#c-scatter .c-scatter-tick-label'))
        .map((label) => label.textContent),
    };
  });
}

async function measureStrip(page) {
  return page.evaluate(() => {
    const heights = [];
    for (const half of document.querySelectorAll('#c-grid .c-cell .c-half')) {
      const bar = half.querySelector('.c-half-bar');
      const halfRect = half.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      heights.push(halfRect.height > 0 ? (barRect.height / halfRect.height) * 100 : 0);
    }
    heights.sort((left, right) => left - right);
    const middle = heights.length / 2;
    return {
      count: heights.length,
      median: heights.length % 2 === 0
        ? (heights[middle - 1] + heights[middle]) / 2
        : heights[Math.floor(middle)],
      lowest: heights[0],
      highest: heights[heights.length - 1],
    };
  });
}

// Indice del testo che l'ordinamento mette in posizione 3: e il terzo bottone
// dell'elenco dei primi 10, che e in ordine di sospetto.
async function rankedIndex(page, position) {
  return page.evaluate(
    (place) => Number(
      document.querySelector(`#c-top li:nth-child(${place}) .c-top-item`)
        .getAttribute('data-index')
    ),
    position
  );
}

async function clickRankedCell(page, index) {
  await page.locator(`#c-grid .c-cell[aria-label^="Testo ${index + 1},"]`).click();
}

async function measureDetail(page, index) {
  return page.evaluate((sampleIndex) => {
    const cell = document.querySelector(`#c-grid .c-cell[aria-label^="Testo ${sampleIndex + 1},"]`);
    const detail = document.getElementById('c-detail');
    const run = document.createElement('span');
    run.style.background = 'var(--run)';
    const warn = document.createElement('span');
    warn.style.background = 'var(--warn)';
    document.body.append(run, warn);
    const tokens = {
      run: getComputedStyle(run).backgroundColor,
      warn: getComputedStyle(warn).backgroundColor,
    };
    run.remove();
    warn.remove();
    const bar = (kind) => {
      const node = detail.querySelector(`.c-detail-bar.is-${kind}`);
      if (!node) {
        return null;
      }
      const fill = node.querySelector('i');
      return {
        width: Number.parseFloat(fill.style.width),
        color: getComputedStyle(fill).backgroundColor,
        number: node.querySelector('.num')?.textContent ?? '',
      };
    };
    const half = (kind) => Number.parseFloat(
      cell.querySelector(`.c-half.c-${kind}`).style.getPropertyValue('--bar-height')
    );
    const rect = detail.getBoundingClientRect();
    return {
      visible: !detail.hidden,
      heading: detail.querySelector('h3')?.textContent ?? '',
      original: bar('original'),
      deduped: bar('deduped'),
      cell: { original: half('orig'), deduped: half('dedup') },
      tokens,
      rect: { top: rect.top, bottom: rect.bottom },
      innerHeight: window.innerHeight,
    };
  }, index);
}

async function measureTop(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#c-top .c-top-item'))
    .map((item) => ({
      height: item.getBoundingClientRect().height,
      clientWidth: item.clientWidth,
      scrollWidth: item.scrollWidth,
      text: item.textContent.replace(/\s+/g, ' ').trim(),
    })));
}

function checkDetail(label, detail, index) {
  assert.equal(detail.visible, true, `${label}: il riquadro del dettaglio e nascosto`);
  assert.ok(detail.original, `${label}: manca la barra dell\u2019originale`);
  assert.ok(detail.deduped, `${label}: manca la barra del gemello`);
  assert.ok(
    Math.abs(detail.original.width - detail.cell.original) <= BAR_TOLERANCE,
    `${label}: la barra dell\u2019originale e larga ${detail.original.width}% contro un quadratino alto `
      + `${detail.cell.original.toFixed(1)}%`
  );
  assert.ok(
    Math.abs(detail.deduped.width - detail.cell.deduped) <= BAR_TOLERANCE,
    `${label}: la barra del gemello e larga ${detail.deduped.width}% contro un quadratino alto `
      + `${detail.cell.deduped.toFixed(1)}%`
  );
  assert.equal(detail.original.color, detail.tokens.run, `${label}: l\u2019originale non ha il colore di --run`);
  assert.equal(detail.deduped.color, detail.tokens.warn, `${label}: il gemello non ha il colore di --warn`);
  assert.equal(
    detail.original.number,
    formatPpl(Math.exp(sampleNll(index).duped)),
    `${label}: il numero dell\u2019originale non e la perplessita`
  );
  assert.equal(
    detail.deduped.number,
    formatPpl(Math.exp(sampleNll(index).deduped)),
    `${label}: il numero del gemello non e la perplessita`
  );
}

function checkTopItems(label, items) {
  assert.equal(items.length, 10, `${label}: attese 10 voci nei primi 10, trovate ${items.length}`);
  const first = items[0].height;
  assert.ok(
    first <= SINGLE_LINE_MAX,
    `${label}: una voce dei primi 10 va a capo (alta ${first.toFixed(1)} px)`
  );
  for (const item of items) {
    assert.ok(
      Math.abs(item.height - first) <= HEIGHT_TOLERANCE,
      `${label}: la voce \u00ab${item.text}\u00bb e alta ${item.height.toFixed(1)} px contro ${first.toFixed(1)}`
    );
    assert.ok(
      item.scrollWidth <= item.clientWidth + 1,
      `${label}: la voce \u00ab${item.text}\u00bb esce dalla sua cella `
        + `(${item.scrollWidth} px di contenuto in ${item.clientWidth} px)`
    );
  }
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });
  const config = buildConfig();

  /* ---- 1366x768, tema chiaro: grafico, striscia, dettaglio, primi 10 ---- */
  {
    const { context, page } = await newSession(browser, config, {
      viewport: { width: 1366, height: 768 },
      colorScheme: 'light',
    });
    await openModeC(page, origin, INVALID_FINGERPRINTS);
    await page.click('#c-run');
    await waitForResult(page);
    await page.waitForTimeout(300);

    const chart = await measureChart(page);
    assert.equal(chart.dots.length, SAMPLES, `punti nel grafico: ${chart.dots.length}`);
    const chartWidth = chart.box.right - chart.box.left;
    const chartHeight = chart.box.bottom - chart.box.top;
    assert.ok(
      Math.abs(chartWidth - chartHeight) < 0.5,
      `l\u2019area del grafico non e quadrata: ${chartWidth}x${chartHeight}`
    );
    const normals = chart.dots.filter((dot) => dot.index < NORMAL);
    assert.equal(normals.length, NORMAL, `punti normali: ${normals.length}`);
    const spreadX = ((Math.max(...normals.map((dot) => dot.cx))
      - Math.min(...normals.map((dot) => dot.cx))) / chartWidth) * 100;
    const spreadY = ((Math.max(...normals.map((dot) => dot.cy))
      - Math.min(...normals.map((dot) => dot.cy))) / chartHeight) * 100;
    assert.ok(
      spreadX >= SPREAD_MIN,
      `i ${NORMAL} testi normali occupano il ${spreadX.toFixed(0)}% della larghezza utile `
        + `(richiesto almeno ${SPREAD_MIN}%)`
    );
    assert.ok(
      spreadY >= SPREAD_MIN,
      `i ${NORMAL} testi normali occupano il ${spreadY.toFixed(0)}% dell\u2019altezza utile `
        + `(richiesto almeno ${SPREAD_MIN}%)`
    );
    report(
      'grafico, scala unica',
      `${NORMAL} punti normali sul ${spreadX.toFixed(0)}% della larghezza e il `
        + `${spreadY.toFixed(0)}% dell\u2019altezza utile, area quadrata`
    );

    assert.ok(chart.threshold, 'manca la retta della soglia dei 10 piu sospetti');
    assert.equal(chart.thresholdLabel, THRESHOLD_LABEL, 'scritta della soglia diversa');
    const rings = chart.dots.filter((dot) => dot.ring);
    assert.equal(rings.length, 10, `punti cerchiati: ${rings.length}`);
    for (const ring of rings) {
      const yOnThreshold = chart.threshold.y1 - (ring.cx - chart.threshold.x1);
      assert.ok(
        ring.cy >= yOnThreshold - LINE_TOLERANCE,
        `il punto cerchiato in posizione del testo ${ring.index + 1} sta sopra la soglia `
          + `(cy ${ring.cy.toFixed(1)} contro ${yOnThreshold.toFixed(1)})`
      );
    }
    assert.ok(
      chart.tickLabels.length >= 6 && chart.tickLabels.length <= 10,
      `tacche disegnate: ${chart.tickLabels.length} (attese da 6 a 10, 3-5 per asse)`
    );
    for (const label of chart.tickLabels) {
      assert.match(label, /^[\d.,]+$/, `tacca non numerica: ${label}`);
    }
    report(
      'soglia e tacche',
      `soglia \u00ab${chart.thresholdLabel}\u00bb con i 10 cerchiati sotto o sulla retta, `
        + `${chart.tickLabels.length / 2} tacche per asse in perplessita `
        + `(${chart.tickLabels.slice(0, chart.tickLabels.length / 2).join(' \u00b7 ')})`
    );

    const strip = await measureStrip(page);
    assert.equal(strip.count, SAMPLES * 2, `barre nella striscia: ${strip.count}`);
    assert.ok(
      strip.median >= MEDIAN_MIN && strip.median <= MEDIAN_MAX,
      `altezza mediana delle barre ${strip.median.toFixed(1)}%, attesa fra ${MEDIAN_MIN}% e ${MEDIAN_MAX}%`
    );
    report(
      'striscia, scala unica',
      `altezza mediana ${strip.median.toFixed(1)}% su ${strip.count} barre `
        + `(da ${strip.lowest.toFixed(0)}% a ${strip.highest.toFixed(0)}%)`
    );

    const third = await rankedIndex(page, 3);
    await clickRankedCell(page, third);
    await page.waitForTimeout(250);
    const detail = await measureDetail(page, third);
    checkDetail('1366x768 chiaro', detail, third);
    report(
      'dettaglio, tema chiaro',
      `testo ${third + 1}: barre ${detail.original.width}% e ${detail.deduped.width}% `
        + `contro quadratini ${detail.cell.original.toFixed(0)}% e ${detail.cell.deduped.toFixed(0)}%, `
        + `numeri ${detail.original.number} e ${detail.deduped.number} in perplessita`
    );

    checkTopItems('1366x768', await measureTop(page));
    report('primi 10 a 1366x768', 'dieci voci alte uguale, nessuna va a capo');
    await page.screenshot({ path: join(SHOTS, 'risultato-1366x768-chiaro.png') });
    await context.close();
  }

  /* ---- 1470x830, tema scuro: stessi colori nella scala scura ---- */
  {
    const { context, page } = await newSession(browser, config, {
      viewport: { width: 1470, height: 830 },
      colorScheme: 'dark',
    });
    await openModeC(page, origin, INVALID_FINGERPRINTS);
    await page.click('#c-run');
    await waitForResult(page);
    await page.waitForTimeout(300);

    const third = await rankedIndex(page, 3);
    await clickRankedCell(page, third);
    await page.waitForTimeout(250);
    const detail = await measureDetail(page, third);
    checkDetail('1470x830 scuro', detail, third);
    report(
      'dettaglio, tema scuro',
      `testo ${third + 1}: gemello ${detail.tokens.warn}, originale ${detail.tokens.run}`
    );

    checkTopItems('1470x830', await measureTop(page));
    report('primi 10 a 1470x830', 'dieci voci alte uguale, nessuna va a capo');
    await page.screenshot({ path: join(SHOTS, 'risultato-1470x830-scuro.png') });
    await context.close();
  }

  /* ---- 390x844: dopo il clic il riquadro sta dentro la finestra ---- */
  {
    const { context, page } = await newSession(browser, config, {
      viewport: { width: 390, height: 844 },
    });
    await openModeC(page, origin, INVALID_FINGERPRINTS);
    await page.click('#c-run');
    await waitForResult(page);
    await page.waitForTimeout(300);

    const third = await rankedIndex(page, 3);
    await clickRankedCell(page, third);
    await page.waitForTimeout(900);
    const detail = await measureDetail(page, third);
    assert.equal(detail.visible, true, '390x844: il riquadro del dettaglio e nascosto');
    assert.ok(
      detail.rect.top >= -0.5,
      `390x844: il riquadro comincia fuori dallo schermo (top ${detail.rect.top.toFixed(1)})`
    );
    assert.ok(
      detail.rect.bottom <= detail.innerHeight + 0.5,
      `390x844: il riquadro finisce sotto lo schermo `
        + `(bottom ${detail.rect.bottom.toFixed(1)} contro ${detail.innerHeight})`
    );
    report(
      'telefono, riquadro in vista',
      `#c-detail dentro la finestra dopo il clic (${detail.rect.top.toFixed(0)}-`
        + `${detail.rect.bottom.toFixed(0)} px in ${detail.innerHeight})`
    );
    await page.screenshot({ path: join(SHOTS, 'dettaglio-390x844.png') });
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');
  console.log('\n228: tutte le prove verdi.');
}

runMain(main);
