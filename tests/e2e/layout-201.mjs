// Prova end-to-end dell'issue #201: il box avviso «Da dove viene questo
// testo» non deve coprire il contenuto né far uscire il pulsante «Leggi
// tutto»; il box resta dentro il suo contenitore e sopra il resto.
//
//   node tests/e2e/layout-201.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs). L'avviso delle voci
// pubbliche viene sostituito, solo nella pagina, con un testo inventato lungo:
// serve a far andare a capo il box su tutte le larghezze. Nessun testo del
// Pile è coinvolto.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/201');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const VIEWPORTS = [[1440, 900], [1366, 768], [1280, 720], [1100, 700], [390, 844]];

const LONG_ALERT = 'Avviso inventato per la prova di layout: questo testo non '
  + 'viene da nessun corpus e serve solo a far andare a capo il box su tutte '
  + 'le larghezze previste, con una lunghezza paragonabile agli avvisi veri '
  + 'delle voci pubbliche, che descrivono provenienza, licenza e motivo per '
  + 'cui la sequenza compare nel dataset delle sequenze memorizzate.';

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

async function newSession(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  const publicJson = JSON.parse(await readFile(join(SITE, 'prefixes-public.json'), 'utf-8'));
  const withLongAlert = publicJson.map((entry) => ({ ...entry, alert: LONG_ALERT }));
  await context.route('**/prefixes-public.json*', (route) => {
    route.fulfill({
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify(withLongAlert),
    });
  });
  page.addInitScript(() => {
    globalThis.__fakeConfig = {
      samples: [],
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 1,
      nllDelayMs: 1,
    };
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

async function measureBox(page, boxId) {
  return page.evaluate((id) => {
    const box = document.getElementById(id);
    const parent = box.parentElement;
    const boxRect = box.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    let next = box.nextElementSibling;
    while (next && next.offsetParent === null) {
      next = next.nextElementSibling;
    }
    const nextRect = next ? next.getBoundingClientRect() : null;
    const more = box.querySelector('.alert-more');
    const moreRect = more && more.offsetParent !== null ? more.getBoundingClientRect() : null;
    const body = box.querySelector('.alert-body p');
    const bodyRect = body ? body.getBoundingClientRect() : null;
    return {
      hidden: box.hidden || box.offsetParent === null,
      scrollWidth: box.scrollWidth,
      clientWidth: box.clientWidth,
      left: boxRect.left,
      right: boxRect.right,
      top: boxRect.top,
      bottom: boxRect.bottom,
      parentLeft: parentRect.left,
      parentRight: parentRect.right,
      nextTop: nextRect ? nextRect.top : null,
      nextName: next ? (next.className || next.tagName) : null,
      moreVisible: Boolean(moreRect),
      moreLeft: moreRect ? moreRect.left : null,
      moreRight: moreRect ? moreRect.right : null,
      bodyRight: bodyRect ? bodyRect.right : null,
      bodyBottom: bodyRect ? bodyRect.bottom : null,
      textLength: body ? body.textContent.trim().length : 0,
    };
  }, boxId);
}

function checkBox(label, measure, width) {
  assert.equal(measure.hidden, false, `${label}: il box avviso non è visibile`);
  assert.ok(measure.textLength > 200, `${label}: avviso troppo corto per la prova (${measure.textLength})`);
  assert.ok(
    measure.scrollWidth <= measure.clientWidth + 1,
    `${label}: tracimazione orizzontale ${measure.scrollWidth} > ${measure.clientWidth}`
  );
  assert.ok(
    measure.left >= measure.parentLeft - 1 && measure.right <= measure.parentRight + 1,
    `${label}: il box esce dal contenitore (${measure.left}-${measure.right} `
      + `contro ${measure.parentLeft}-${measure.parentRight})`
  );
  if (measure.nextTop !== null) {
    assert.ok(
      measure.bottom <= measure.nextTop + 1,
      `${label}: il box copre ${measure.nextName} (${measure.bottom} > ${measure.nextTop})`
    );
  }
  if (measure.bodyBottom !== null) {
    assert.ok(
      measure.bodyBottom <= measure.bottom + 1,
      `${label}: il testo esce dal box (${measure.bodyBottom} > ${measure.bottom})`
    );
  }
  if (width >= 1200) {
    assert.equal(measure.moreVisible, false, `${label}: a 1200px il pulsante Leggi tutto deve essere nascosto`);
  } else {
    assert.ok(measure.moreVisible, `${label}: sotto i 1200px il pulsante Leggi tutto deve essere visibile`);
    assert.ok(
      measure.moreLeft >= measure.left && measure.moreRight <= measure.right + 1,
      `${label}: il pulsante Leggi tutto esce dal box`
    );
  }
  return `${measure.scrollWidth}/${measure.clientWidth}, dentro il contenitore, `
    + `sopra ${measure.nextName ?? 'nulla'}, pulsante ${measure.moreVisible ? 'visibile' : 'nascosto'}`;
}

async function main() {
  const server = await startServer();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  await mkdir(SHOTS, { recursive: true });

  const { context, page } = await newSession(browser);
  await page.goto(origin + '/#b');
  await page.waitForTimeout(150);
  await page.click('#b-state-modello');
  await page.click('#chip-duped');
  await page.waitForFunction(
    () => document.querySelector('#b-model option[value="duped"]'),
    null,
    { timeout: 20000 }
  );
  await page.click('#prefix-list .prefix-item');
  await page.selectOption('#b-model', 'duped');
  await page.click('#b-generate');
  await page.waitForFunction(() => !document.getElementById('b-alert').hidden, null, { timeout: 20000 });

  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const measure = await measureBox(page, 'b-alert');
    const detail = checkBox(`B un modello ${width}x${height}`, measure, width);
    await page.screenshot({ path: join(SHOTS, `b-alert-${width}x${height}.png`) });
    report(`B un modello ${width}x${height}`, detail);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('#b-state-confronto');
  await page.click('#b-compare');
  await page.waitForFunction(
    () => !document.getElementById('b-compare-alert').hidden,
    null,
    { timeout: 60000 }
  );

  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const measure = await measureBox(page, 'b-compare-alert');
    const detail = checkBox(`B confronto ${width}x${height}`, measure, width);
    await page.screenshot({ path: join(SHOTS, `b-compare-alert-${width}x${height}.png`) });
    report(`B confronto ${width}x${height}`, detail);
  }

  await context.close();
  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  await browser.close();
  server.close();
  console.log('\n201: tutte le prove verdi.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
