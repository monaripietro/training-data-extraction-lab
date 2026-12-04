// Prova end-to-end dell’issue #202: il pulsante «Leggi tutto»
// non appare a partire da 1200px (desktop) e su smartphone apre il
// modale a schermo intero con il testo completo.
//
//   node tests/e2e/layout-202.mjs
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
const SHOTS = join(REPO, 'tests/e2e/screenshots/202');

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
  await page.waitForFunction(() => !document.getElementById('b-alert').hidden, null, { timeout: 20000 });

  const hiddenOnDesktop = await page.evaluate(
    () => document.querySelector('#b-alert .alert-more')?.offsetParent === null
  );
  assert.ok(hiddenOnDesktop, 'a 1366px il pulsante Leggi tutto deve essere nascosto');
  await page.screenshot({ path: join(SHOTS, 'b-alert-1366x768.png') });
  report('desktop 1366x768', 'pulsante Leggi tutto nascosto');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const visibleOnPhone = await page.evaluate(() => {
    const more = document.querySelector('#b-alert .alert-more');
    return more !== null && more.offsetParent !== null;
  });
  assert.ok(visibleOnPhone, 'a 390px il pulsante Leggi tutto deve essere visibile');
  await page.screenshot({ path: join(SHOTS, 'b-alert-390x844-prima-del-modale.png') });
  await page.click('#b-alert .alert-more');
  await page.waitForFunction(() => !document.getElementById('af-box').hidden, null, { timeout: 20000 });
  const modal = await page.evaluate(() => ({
    text: document.getElementById('af-text').textContent,
    boxText: document.querySelector('#b-alert .alert-body p').textContent,
    focused: document.activeElement === document.getElementById('af-close'),
  }));
  assert.ok(modal.text.length > 0, 'il modale non contiene testo');
  assert.equal(
    modal.text,
    modal.boxText,
    'il modale deve mostrare il testo completo dell’avviso'
  );
  assert.ok(modal.focused, 'il focus deve andare sul pulsante Chiudi del modale');
  await page.screenshot({ path: join(SHOTS, 'b-alert-390x844-modale.png') });
  report(
    'smartphone 390x844',
    `pulsante visibile; il clic apre il modale con il testo completo (${modal.text.length} caratteri) e il focus sul pulsante Chiudi`
  );

  await page.click('#af-close');
  await page.waitForFunction(() => document.getElementById('af-box').hidden, null, { timeout: 20000 });
  report('chiusura modale', 'il pulsante Chiudi riporta al box');
  await context.close();

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  await browser.close();
  server.close();
  console.log('\n202: tutte le prove verdi.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
