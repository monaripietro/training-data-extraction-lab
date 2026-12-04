// Prova end-to-end dell'issue #195: nella modalit\u00e0 B il pulsante
// \u00abLeggi tutto\u00bb non si sovrappone al testo del box \u00abDa dove viene
// questo testo\u00bb e il testo riempie il box su pi\u00f9 righe.
//
//   node tests/e2e/layout-195.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs).

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/195');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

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
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  page.addInitScript(() => {
    globalThis.__fakeConfig = { samples: [], defaultNll: { duped: 8, deduped: 8 }, genDelayMs: 1, nllDelayMs: 1 };
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

function measureAlert(page) {
  return page.evaluate(() => {
    const box = document.getElementById('b-alert');
    const p = box.querySelector('.alert-body p');
    const more = box.querySelector('.alert-more');
    const pRect = p.getBoundingClientRect();
    const moreRect = more.getBoundingClientRect();
    const style = getComputedStyle(p);
    return {
      boxHeight: Math.round(box.getBoundingClientRect().height),
      lineHeight: Number.parseFloat(style.lineHeight),
      pLeft: Math.round(pRect.left),
      pRight: Math.round(pRect.right),
      pHeight: Math.round(pRect.height),
      pTop: Math.round(pRect.top),
      moreLeft: Math.round(moreRect.left),
      moreRight: Math.round(moreRect.right),
      moreTop: Math.round(moreRect.top),
    };
  });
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
  await page.waitForFunction(() => document.querySelector('#b-model option[value="duped"]'), null, { timeout: 20000 });
  await page.click('#prefix-list .prefix-item');
  await page.selectOption('#b-model', 'duped');
  await page.click('#b-generate');
  await page.waitForFunction(() => !document.getElementById('b-result').hidden, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.getElementById('b-alert').hidden, null, { timeout: 20000 });

  const notes = [];
  for (const [width, height] of [[1100, 700], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    const data = await measureAlert(page);
    assert.ok(
      data.moreLeft >= data.pRight - 1,
      `il pulsante si sovrappone al testo a ${width}: p.right=${data.pRight}, button.left=${data.moreLeft}`
    );
    assert.ok(
      data.pHeight >= data.lineHeight * 1.9,
      `il testo non riempie il box a ${width}: ${data.pHeight}px su righe da ${data.lineHeight}px`
    );
    notes.push(`${width}: p ${data.pLeft}\u2192${data.pRight}px (${data.pHeight}px, righe da ${data.lineHeight}px), pulsante da ${data.moreLeft}px, box ${data.boxHeight}px`);
  }

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(200);
  const hiddenOnDesktop = await page.evaluate(
    () => document.querySelector('#b-alert .alert-more')?.offsetParent === null
  );
  assert.ok(hiddenOnDesktop, 'a 1366px il pulsante Leggi tutto deve essere nascosto (issue #202)');
  await page.screenshot({ path: join(SHOTS, 'b-alert-1366x768.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(SHOTS, 'b-alert-390x844.png') });
  report('alert box B', notes.join('; ') + '; screenshot salvati (1366\u00d7768 e 390\u00d7844)');
  await context.close();

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  await browser.close();
  server.close();
  console.log('\n195: tutte le prove verdi.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
