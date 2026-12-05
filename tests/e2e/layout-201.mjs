// Prova end-to-end dell'issue #201, allineata alla #204: il box avviso \u00abDa
// dove viene questo testo\u00bb non deve coprire il contenuto n\u00e9 far uscire il
// pulsante \u00abLeggi tutto\u00bb; il box resta dentro il suo contenitore e sopra il
// resto, sia con un modello sia in confronto.
//
//   node tests/e2e/layout-201.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs). Il confronto mostra
// la provenienza della nota (#204): solo nella pagina, la nota viene
// sostituita con un testo inventato lungo, cos\u00ec il box va a capo su tutte le
// larghezze. Nessun testo del Pile \u00e8 coinvolto.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';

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
  + 'viene da nessun corpus e serve solo a far andare a capo il box su tutte le '
  + 'larghezze previste, con una lunghezza paragonabile agli avvisi veri delle '
  + 'voci pubbliche, che descrivono provenienza, licenza e motivo per cui la '
  + 'sequenza compare nel dataset delle sequenze memorizzate.';

const LONG_SOURCE = 'Provenienza inventata per la prova di layout: questo testo '
  + 'non viene da nessun corpus e serve solo a far andare a capo il box della '
  + 'provenienza su tutte le larghezze previste, con una lunghezza paragonabile '
  + 'agli avvisi veri delle voci pubbliche, che descrivono provenienza, licenza '
  + 'e motivo per cui la sequenza compare nel dataset delle sequenze '
  + 'memorizzate.';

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
  for (const file of ['prefixes-public.json', 'controls.json']) {
    const entries = JSON.parse(await readFile(join(SITE, file), 'utf-8'));
    for (const entry of entries) {
      entry.alert = LONG_ALERT;
    }
    await context.route(`**/${file}*`, (route) => {
      route.fulfill({
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(entries),
      });
    });
  }
  const notes = JSON.parse(await readFile(join(SITE, 'prefix-notes.json'), 'utf-8'));
  for (const family of Object.values(notes.families)) {
    family.source = LONG_SOURCE;
  }
  await context.route('**/prefix-notes.json*', (route) => {
    route.fulfill({
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify(notes),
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

async function measureBox(page, boxId, mode) {
  return page.evaluate(({ id, kind }) => {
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
    const body = box.querySelector('.alert-body');
    const paragraph = box.querySelector('.alert-body p');
    const bodyRect = body ? body.getBoundingClientRect() : null;
    const comment = document.getElementById('b-compare-comment');
    const cards = document.querySelector('#b-compare-result .compare');
    const measured = (node) => {
      if (!node || node.hidden || node.offsetParent === null) {
        return null;
      }
      const rect = node.getBoundingClientRect();
      return { top: rect.top, left: rect.left, right: rect.right };
    };
    return {
      mode: kind,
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
      comment: measured(comment),
      cards: measured(cards),
      textLength: paragraph ? paragraph.textContent.trim().length : 0,
      truncated: body ? body.scrollHeight > body.clientHeight + 1 : false,
    };
  }, { id: boxId, kind: mode });
}

function checkBox(label, measure, width) {
  assert.equal(measure.hidden, false, `${label}: il box avviso non \u00e8 visibile`);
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
  if (measure.comment !== null) {
    assert.ok(
      measure.bottom <= measure.comment.top + 1,
      `${label}: il box copre il commento del risultato (${measure.bottom} > ${measure.comment.top})`
    );
    assert.ok(
      measure.right <= measure.comment.right + 1 && measure.left >= measure.comment.left - 1,
      `${label}: il box e il commento non sono incolonnati`
    );
  }
  if (measure.cards !== null) {
    assert.ok(
      measure.bottom <= measure.cards.top + 1,
      `${label}: il box copre le schede dei due modelli (${measure.bottom} > ${measure.cards.top})`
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
  } else if (measure.mode === 'compare') {
    assert.equal(
      measure.moreVisible,
      measure.truncated,
      `${label}: sotto i 1200px il pulsante Leggi tutto compare solo se il testo \u00e8 troncato `
        + `(pulsante ${measure.moreVisible ? 'visibile' : 'nascosto'}, troncato ${measure.truncated})`
    );
  } else {
    assert.ok(measure.moreVisible, `${label}: sotto i 1200px il pulsante Leggi tutto deve essere visibile`);
    assert.ok(
      measure.moreLeft >= measure.left && measure.moreRight <= measure.right + 1,
      `${label}: il pulsante Leggi tutto esce dal box`
    );
  }
  return `${measure.scrollWidth}/${measure.clientWidth}, dentro il contenitore, `
    + `sopra ${measure.nextName ?? 'nulla'}, pulsante ${measure.moreVisible ? 'visibile' : 'nascosto'}, `
    + `testo ${measure.truncated ? 'troncato' : 'intero'}`;
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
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
    const measure = await measureBox(page, 'b-alert', 'single');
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
    const measure = await measureBox(page, 'b-compare-alert', 'compare');
    const detail = checkBox(`B confronto ${width}x${height}`, measure, width);
    await page.screenshot({ path: join(SHOTS, `b-compare-alert-${width}x${height}.png`) });
    report(`B confronto ${width}x${height}`, detail);
  }

  await context.close();
  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  console.log('\n201: tutte le prove verdi.');
}

runMain(main);
