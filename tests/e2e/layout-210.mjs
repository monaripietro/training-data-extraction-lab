// Prova end-to-end dell'issue #210: la griglia della modalit\u00e0 C \u00e8 una striscia
// a larghezza fissa, larga come la pagina, con i 100 quadratini su una sola
// riga: si scorre in orizzontale (scroll nativo e trascinamento del puntatore)
// e le celle restano della stessa misura in tutti e quattro i passi.
//
// Revisione del 5/12: la striscia tiene **sempre** la larghezza utile della
// vista, in tutti e quattro i passi. Grafico e riquadri stanno sotto, non di
// fianco, quindi `clientWidth` non cambia fra un passo e l'altro.
//
//   node tests/e2e/layout-210.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs) con NLL e ritardi
// inventati: nessun modello o dataset viene scaricato.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/210');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const VIEWPORTS = [[1366, 768], [1470, 830], [390, 844]];
const SAMPLES = 100;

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
    samples.push({ ids, nll: { duped: 2 + index * 0.05, deduped: 8 - index * 0.02 }, text: '' });
  }
  return samples;
}

async function newSession(browser, samples, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  await page.addInitScript((config) => {
    globalThis.__fakeConfig = {
      samples: config,
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 30,
      nllDelayMs: 30,
    };
  }, samples);
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

async function measureStrip(page) {
  return page.evaluate(() => {
    const wrap = document.querySelector('.c-grid-wrap');
    const cells = Array.from(document.querySelectorAll('#c-grid .c-cell'));
    const tops = cells.map((cell) => cell.offsetTop);
    const widths = cells.map((cell) => cell.offsetWidth);
    const heights = cells.map((cell) => cell.offsetHeight);
    const axis = document.getElementById('c-axis');
    const axisParts = Array.from(axis.querySelectorAll('span'));
    const view = document.getElementById('view-c');
    const viewStyle = getComputedStyle(view);
    return {
      cells: cells.length,
      topSpread: tops.length > 0 ? Math.max(...tops) - Math.min(...tops) : 0,
      widthSpread: widths.length > 0 ? Math.max(...widths) - Math.min(...widths) : 0,
      heightSpread: heights.length > 0 ? Math.max(...heights) - Math.min(...heights) : 0,
      cellWidth: widths[0] ?? 0,
      scrollWidth: wrap.scrollWidth,
      clientWidth: wrap.clientWidth,
      wrapWidth: Math.round(wrap.getBoundingClientRect().width),
      viewWidth: Math.round(
        view.clientWidth
          - Number.parseFloat(viewStyle.paddingLeft)
          - Number.parseFloat(viewStyle.paddingRight)
      ),
      viewScroll: view.scrollHeight > view.clientHeight + 1,
      pageWidth: window.innerWidth,
      pageScrollWidth: document.documentElement.scrollWidth,
      scrollLeft: wrap.scrollLeft,
      axisVisible: !axis.hidden,
      axisFirst: axisParts[0]?.textContent.trim() ?? '',
      axisLast: axisParts[axisParts.length - 1]?.textContent.trim() ?? '',
      topCount: cells.filter((cell) => cell.classList.contains('is-top')).length,
      firstTenTop: cells.slice(0, 10).every((cell) => cell.classList.contains('is-top')),
    };
  });
}

function checkStrip(label, strip) {
  assert.equal(strip.cells, SAMPLES, `${label}: attese ${SAMPLES} celle, trovate ${strip.cells}`);
  assert.ok(strip.topSpread <= 1, `${label}: i quadratini non stanno su una sola riga (${strip.topSpread}px)`);
  assert.ok(strip.widthSpread <= 1, `${label}: larghezze diverse (${strip.widthSpread}px)`);
  assert.ok(strip.heightSpread <= 1, `${label}: altezze diverse (${strip.heightSpread}px)`);
  assert.ok(
    strip.scrollWidth > strip.clientWidth,
    `${label}: la striscia non scorre (${strip.scrollWidth} <= ${strip.clientWidth})`
  );
  assert.ok(
    strip.wrapWidth <= strip.pageWidth + 1,
    `${label}: la striscia allarga la pagina (${strip.wrapWidth} > ${strip.pageWidth})`
  );
  assert.ok(
    strip.pageScrollWidth <= strip.pageWidth + 1,
    `${label}: la pagina scorre in orizzontale (${strip.pageScrollWidth} > ${strip.pageWidth})`
  );
  return `${SAMPLES} celle da ${strip.cellWidth}px su una riga, ${strip.scrollWidth}/${strip.clientWidth} px scorrevoli`;
}

function checkWidths(label, steps) {
  const widths = steps.map((step) => step.clientWidth);
  const spread = Math.max(...widths) - Math.min(...widths);
  assert.ok(
    spread <= 1,
    `${label}: la striscia cambia larghezza fra i passi (${widths.join('/')} px, ${spread} px di scarto)`
  );
  return widths;
}

function checkAgainstView(label, step) {
  assert.ok(
    Math.abs(step.clientWidth - step.viewWidth) <= 1,
    `${label}: la striscia non \u00e8 larga come la vista `
      + `(${step.clientWidth} px contro ${step.viewWidth} px utili)`
  );
  return step.clientWidth;
}

function checkAxisAndTop(label, strip) {
  assert.ok(strip.axisVisible, `${label}: manca l\u2019asse orizzontale`);
  assert.match(strip.axisFirst, /pi\u00f9 sospetti/, `${label}: l\u2019asse non parte da \u00abpi\u00f9 sospetti\u00bb`);
  assert.match(strip.axisLast, /meno sospetti/, `${label}: l\u2019asse non finisce con \u00abmeno sospetti\u00bb`);
  assert.equal(strip.topCount, 10, `${label}: attese 10 celle \u00abis-top\u00bb, trovate ${strip.topCount}`);
  assert.ok(strip.firstTenTop, `${label}: le prime 10 celle non sono tutte \u00abis-top\u00bb`);
}

async function dragStrip(page) {
  await page.evaluate(() => {
    document.querySelector('.c-grid-wrap').scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(150);
  const wrapBox = await page.locator('.c-grid-wrap').boundingBox();
  const gridBox = await page.locator('#c-grid').boundingBox();
  const y = gridBox.y + gridBox.height / 2;
  await page.mouse.move(wrapBox.x + wrapBox.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(wrapBox.x + 20, y, { steps: 8 });
  await page.mouse.up();
  return page.evaluate(() => document.querySelector('.c-grid-wrap').scrollLeft);
}

async function resetScroll(page) {
  await page.evaluate(() => {
    document.querySelector('.c-grid-wrap').scrollLeft = 0;
  });
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });
  const samples = await buildConfig();

  for (const [width, height] of VIEWPORTS) {
    const label = `${width}x${height}`;
    const { context, page } = await newSession(browser, samples, { width, height });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(
      () => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.',
      null,
      { timeout: 60000 }
    );
    await page.click('#c-run');

    await page.waitForFunction(() => {
      const step = document.querySelector('#c-step-1');
      const count = document.querySelector('#c-step-1 .c-step-count')?.textContent ?? '';
      return step.classList.contains('is-current') && count !== '0/100';
    }, null, { timeout: 60000 });
    const step1 = await measureStrip(page);
    const detail1 = checkStrip(`${label}, passo 1`, step1);
    assert.equal(step1.axisVisible, false, `${label}, passo 1: l\u2019asse compare solo dopo l\u2019ordinamento`);
    assert.equal(step1.topCount, 0, `${label}, passo 1: nessuna cella pu\u00f2 essere \u00abis-top\u00bb`);

    await page.waitForFunction(
      () => document.getElementById('c-step-2').classList.contains('is-current'),
      null,
      { timeout: 120000 }
    );
    const step2 = await measureStrip(page);
    const detail2 = checkStrip(`${label}, passo 2`, step2);
    assert.equal(step2.topCount, 0, `${label}, passo 2: la fascia arriva a ordinamento finito`);

    await page.waitForFunction(
      () => document.getElementById('c-step-3').classList.contains('is-current'),
      null,
      { timeout: 120000 }
    );
    const step3 = await measureStrip(page);
    const detail3 = checkStrip(`${label}, passo 3`, step3);
    checkAxisAndTop(`${label}, passo 3`, step3);

    await page.waitForFunction(
      () => !document.getElementById('c-result').hidden,
      null,
      { timeout: 180000 }
    );
    await page.waitForTimeout(300);
    await resetScroll(page);
    const step4 = await measureStrip(page);
    const detail4 = checkStrip(`${label}, passo 4`, step4);
    checkAxisAndTop(`${label}, passo 4`, step4);

    const widths = checkWidths(label, [step1, step2, step3, step4]);
    for (const [position, step] of [step1, step2, step3, step4].entries()) {
      checkAgainstView(`${label}, passo ${position + 1}`, step);
    }

    /* ---- a risultato pronto: frase e grafico visibili senza scorrere ---- */
    const visible = await page.evaluate(() => {
      const view = document.getElementById('view-c');
      view.scrollTop = 0;
      const summary = document.getElementById('c-summary').getBoundingClientRect();
      const card = document.getElementById('c-scatter-card');
      const cardRect = card.getBoundingClientRect();
      return {
        summaryTop: Math.round(summary.top),
        summaryBottom: Math.round(summary.bottom),
        cardTop: Math.round(cardRect.top),
        cardVisible: Math.round(Math.min(cardRect.bottom, window.innerHeight) - cardRect.top),
        innerHeight: window.innerHeight,
      };
    });
    if (width >= 1200) {
      assert.ok(
        visible.summaryTop >= -1 && visible.summaryBottom <= visible.innerHeight + 1,
        `${label}: la frase del risultato non e visibile senza scorrere `
          + `(${visible.summaryTop}-${visible.summaryBottom} su ${visible.innerHeight})`
      );
      assert.ok(
        visible.cardTop >= -1 && visible.cardVisible >= 60,
        `${label}: la parte superiore del grafico non e visibile senza scorrere `
          + `(${visible.cardVisible} px visibili da ${visible.cardTop})`
      );
    }

    /* ---- clic vero su un quadratino: il dettaglio si apre (#210, revisione) ---- */
    await page.evaluate(() => {
      const view = document.getElementById('view-c');
      if (view.scrollTop) {
        view.scrollTop = 0;
      }
    });
    await resetScroll(page);
    const cell = page.locator('#c-grid .c-cell').nth(4);
    await cell.scrollIntoViewIfNeeded();
    await cell.click();
    await page.waitForFunction(
      () => !document.getElementById('c-detail').hidden,
      null,
      { timeout: 5000 }
    ).catch(() => {});
    const detailOpen = await page.evaluate(() => ({
      hidden: document.getElementById('c-detail').hidden,
      text: document.getElementById('c-detail').textContent.replace(/\s+/g, ' ').trim(),
    }));
    assert.equal(
      detailOpen.hidden,
      false,
      `${label}: un clic vero su un quadratino non apre il riquadro del testo`
    );
    assert.match(detailOpen.text, /Testo \d+/, `${label}: riquadro del testo senza intestazione`);

    const dragged = await dragStrip(page);
    assert.ok(
      dragged > step4.scrollLeft + 20,
      `${label}: il trascinamento non sposta la striscia (scrollLeft ${step4.scrollLeft} \u2192 ${dragged})`
    );
    await resetScroll(page);
    await page.screenshot({ path: join(SHOTS, `striscia-${label}.png`) });

    report(`${label}, passo 1`, detail1);
    report(`${label}, passo 2`, detail2);
    report(`${label}, passo 3`, detail3);
    report(`${label}, passo 4`, detail4);
    report(
      `${label}, larghezza`,
      `stessa striscia nei quattro passi (${widths.join('/')} px), pari alla vista `
        + `(${step4.viewWidth} px utili)`
    );
    report(
      `${label}, scorrimento della vista`,
      step4.viewScroll ? 'a risultato pronto scorre l\u2019area della C' : 'tutto dentro la vista'
    );
    report(`${label}, clic`, `un clic vero sulla cella 5 apre il dettaglio (${detailOpen.text.slice(0, 24)}...)`);
    report(
      `${label}, risultato`,
      `frase ${visible.summaryTop}-${visible.summaryBottom} px e ${visible.cardVisible} px di grafico dentro lo schermo (${visible.innerHeight})`
    );
    report(`${label}, trascinamento`, `scrollLeft 0 \u2192 ${dragged}`);
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');
  console.log('\n210: tutte le prove verdi.');
}

runMain(main);
