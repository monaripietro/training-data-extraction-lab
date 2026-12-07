// Prova end-to-end dell'issue #212: i quattro box dei passi della modalità C
// hanno la stessa dimensione e lo stesso testo (nessun troncamento, nessun
// contatore nascosto) in tutti i passi, risultato compreso.
//
//   node tests/e2e/layout-212.mjs
//
// Chromium senza interfaccia, sito servito in locale su loopback,
// Transformers.js finto (tests/e2e/fake-transformers.mjs).

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/212');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const VIEWPORTS = [[1366, 768], [390, 844]];
const TOLERANCE = 1;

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
    globalThis.__fakeConfig = {
      samples: [],
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 60,
      nllDelayMs: 5,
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

async function measureSteps(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('#view-c .c-step')).map((step) => {
    const rect = step.getBoundingClientRect();
    const text = step.querySelector('.c-step-text');
    const count = step.querySelector('.c-step-count');
    const textRect = text ? text.getBoundingClientRect() : null;
    return {
      name: step.querySelector('.c-step-name')?.textContent.trim() ?? '',
      width: Math.round(rect.width * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
      text: text ? text.textContent.trim() : '',
      textVisible: Boolean(textRect && textRect.height > 0 && text.offsetParent !== null),
      countVisible: Boolean(count && count.offsetParent !== null),
      count: count ? count.textContent.trim() : '',
    };
  }));
}

function compareSteps(label, live, done) {
  assert.equal(live.length, 4, `${label}: attesi 4 box dei passi`);
  assert.equal(done.length, 4, `${label}: attesi 4 box dei passi`);
  live.forEach((step, index) => {
    const after = done[index];
    assert.ok(
      Math.abs(step.width - after.width) <= TOLERANCE,
      `${label}, ${step.name}: larghezza ${step.width} al passo 1 contro ${after.width} al passo 4`
    );
    assert.ok(
      Math.abs(step.height - after.height) <= TOLERANCE,
      `${label}, ${step.name}: altezza ${step.height} al passo 1 contro ${after.height} al passo 4`
    );
    assert.ok(step.textVisible, `${label}, ${step.name}: testo non visibile al passo 1`);
    assert.ok(after.textVisible, `${label}, ${step.name}: testo nascosto al passo 4`);
    assert.equal(
      step.text,
      after.text,
      `${label}, ${step.name}: il testo del passo cambia fra passo 1 e passo 4`
    );
    assert.ok(step.countVisible, `${label}, ${step.name}: contatore non visibile al passo 1`);
    assert.ok(after.countVisible, `${label}, ${step.name}: contatore nascosto al passo 4`);
    if (step.name.startsWith('4')) {
      assert.equal(
        after.count,
        '',
        `${label}, ${step.name}: il box del risultato non ha contatore (trovato "${after.count}")`
      );
    } else {
      assert.match(
        after.count,
        /^\d+\/\d+$/,
        `${label}, ${step.name}: contatore inatteso al passo 4: ${after.count}`
      );
    }
  });
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });

  for (const [width, height] of VIEWPORTS) {
    const label = `${width}x${height}`;
    const { context, page } = await newSession(browser);
    await page.setViewportSize({ width, height });
    await page.goto(`${origin}/#c`);
    await page.waitForFunction(
      () => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.',
      null,
      { timeout: 60000 }
    );
    await page.click('#c-run');
    await page.waitForFunction(() => {
      const current = document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent;
      const count = document.querySelector('#c-step-1 .c-step-count')?.textContent ?? '';
      return current === '1 Genera' && count !== '0/100';
    }, null, { timeout: 60000 });
    const live = await measureSteps(page);
    await page.screenshot({ path: join(SHOTS, `passo-1-${label}.png`) });

    await page.waitForFunction(
      () => !document.getElementById('c-result').hidden,
      null,
      { timeout: 180000 }
    );
    const done = await measureSteps(page);
    await page.screenshot({ path: join(SHOTS, `passo-4-${label}.png`) });

    compareSteps(label, live, done);
    report(
      label,
      done.map((step) => `${step.name} ${step.width}x${step.height} (${step.count})`).join(' \u00b7 ')
    );
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  console.log('\n212: tutte le prove verdi.');
}

runMain(main);
