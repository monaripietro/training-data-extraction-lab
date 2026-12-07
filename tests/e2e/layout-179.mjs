// Prove end-to-end dell'issue #179 (pannelli dopo il ridimensionamento,
// pulsanti di aiuto raggruppati, barra in alto). Chromium senza interfaccia,
// sito servito in locale su loopback, Transformers.js finto dove serve.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runMain, track } from './harness.mjs';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const SITE = join(REPO, 'site');
const SHOTS = join(REPO, 'tests/e2e/screenshots/179');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

async function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      const file = join(SITE, url.pathname === '/' ? 'index.html' : url.pathname);
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch (error) {
      response.writeHead(404);
      response.end('not found');
    }
  });
  await new Promise((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
  return server;
}

const consoleErrors = [];

async function newSession(browser, config = { samples: [], defaultNll: { duped: 8, deduped: 8 } }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 657 } });
  const page = await context.newPage();
  const fake = await readFile(join(REPO, 'tests/e2e/fake-transformers.mjs'), 'utf-8');
  await context.route('https://cdn.jsdelivr.net/**', (route) => {
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fake });
  });
  page.addInitScript((cfg) => { globalThis.__fakeConfig = cfg; }, config);
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  return { context, page };
}

function report(name, detail) {
  console.log(`ok   - ${name}: ${detail}`);
}

async function measureHelp(page, viewId) {
  return page.evaluate((id) => {
    const view = document.getElementById(id);
    const buttons = Array.from(view.querySelectorAll('.view-help .help')).filter(
      (node) => !node.hidden && node.offsetParent !== null
    );
    const rects = buttons.map((node) => {
      const rect = node.getBoundingClientRect();
      return { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top) };
    });
    const style = getComputedStyle(view);
    const viewRect = view.getBoundingClientRect();
    return {
      count: buttons.length,
      rects,
      // Bordo destro del contenuto: clientWidth esclude la barra di scorrimento
      // (anche quando lo spazio e riservato con scrollbar-gutter), che
      // getBoundingClientRect().right invece include. Nella C, a risultato
      // pronto, l'area della vista scorre: senza questa misura i pulsanti di
      // aiuto risulterebbero spostati a sinistra di quanto e largo lo spazio
      // riservato alla barra.
      contentRight: Math.round(
        viewRect.left + view.clientWidth - Number.parseFloat(style.paddingRight)
      ),
    };
  }, viewId);
}

async function main() {
  const server = track(await startServer());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = track(await chromium.launch());
  await mkdir(SHOTS, { recursive: true });

  /* ---- 1. Pannelli dopo il ridimensionamento ---- */
  {
    const { context, page } = await newSession(browser);
    await page.goto(origin);
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.click('#more-toggle');
    assert.equal(await page.getAttribute('#more-panel', 'hidden'), null, 'pannello \u22ef non aperto');
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.waitForTimeout(200);
    assert.equal(await page.getAttribute('#more-panel', 'hidden'), '', 'pannello \u22ef non chiuso');
    assert.equal(await page.getAttribute('#more-toggle', 'aria-expanded'), 'false');
    assert.equal(await page.getAttribute('#side-scrim', 'hidden'), '', 'velatura dei prefissi presente');
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(200);
    assert.equal(await page.getAttribute('#more-panel', 'hidden'), '', 'pannello \u22ef riaperto da solo');
    await page.click('#more-toggle');
    await page.click('#more-toggle');
    await page.click('#open-prefixes');
    assert.equal(await page.getAttribute('#side-scrim', 'hidden'), null, 'pannello prefissi non aperto');
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.waitForTimeout(200);
    const sidebarOpen = await page.evaluate(() => document.querySelector('.sidebar').classList.contains('is-open'));
    assert.equal(sidebarOpen, false, 'pannello prefissi non chiuso');
    assert.equal(await page.getAttribute('#side-scrim', 'hidden'), '');
    report('pannelli', 'a 1100\u00d7700 \u00ab\u22ef\u00bb e prefissi aperti; a 1470\u00d7830 entrambi chiusi (hidden, aria-expanded="false", nessuna velatura); a 1100 restano chiusi');
    await context.close();
  }

  /* ---- 2. Pulsanti di aiuto ---- */
  {
    const { context, page } = await newSession(browser);
    const notes = [];
    for (const [width, height] of [[1366, 657], [1470, 830]]) {
      await page.setViewportSize({ width, height });
      for (const case_ of ['a', 'b-modello', 'b-confronto', 'c']) {
        if (case_ === 'b-modello') {
          await page.goto(origin + '/#b');
          await page.waitForTimeout(150);
          await page.click('#b-state-modello');
        } else if (case_ === 'b-confronto') {
          await page.click('#b-state-confronto');
        } else {
          await page.goto(origin + '/#' + case_);
        }
        await page.waitForTimeout(150);
        const viewId = case_.startsWith('b') ? 'view-b' : `view-${case_}`;
        const data = await measureHelp(page, viewId);
        assert.ok(data.count >= 2, `troppi pochi aiuti in ${case_}`);
        for (const rect of data.rects) {
          assert.ok(Math.abs(rect.top - data.rects[0].top) <= 1, `aiuti su righe diverse in ${case_} @${width}`);
        }
        for (let index = 1; index < data.rects.length; index += 1) {
          const gap = data.rects[index].left - data.rects[index - 1].right;
          assert.ok(gap <= 12, `aiuti non adiacenti in ${case_} @${width}: ${gap} px`);
        }
        const lastRight = data.rects[data.rects.length - 1].right;
        assert.ok(
          Math.abs(lastRight - data.contentRight) <= 2,
          `ultimo aiuto non allineato a destra in ${case_} @${width}`
        );
        const gaps = data.rects.slice(1).map((rect, index) => rect.left - data.rects[index].right);
        notes.push(`${case_}@${width}: ${data.count} aiuti, distanze ${gaps.join('/')}, allineato a destra (${lastRight})`);
      }
    }
    report('pulsanti di aiuto', notes.join('; '));
    await context.close();
  }

  /* ---- 3. Barra in alto ---- */
  {
    const { context, page } = await newSession(browser);
    const notes = [];
    await page.goto(origin);
    for (const width of [1200, 1280, 1366, 1470, 1920]) {
      await page.setViewportSize({ width, height: 830 });
      await page.waitForTimeout(150);
      const data = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('.topbar > *')).filter(
          (node) => node.offsetParent !== null
        );
        const centers = items.map((node) => {
          const rect = node.getBoundingClientRect();
          return Math.round((rect.top + rect.bottom) / 2);
        });
        const scrollWidth = document.documentElement.scrollWidth;
        return {
          labels: items.map((node) => node.id || node.className.split(' ')[0]),
          centers,
          scrollWidth,
          innerWidth: window.innerWidth,
        };
      });
      for (const center of data.centers) {
        assert.ok(Math.abs(center - data.centers[0]) <= 1, `elemento non centrato o a capo a ${width}: ${JSON.stringify(data.labels)}`);
      }
      assert.equal(data.scrollWidth, data.innerWidth, `scorrimento orizzontale a ${width}`);
      notes.push(`${width}: ${data.centers.length} elementi centrati a ${data.centers[0]}, scrollWidth=${data.scrollWidth}`);
    }
    await page.setViewportSize({ width: 1366, height: 830 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, 'topbar-1366x830.png') });
    await page.setViewportSize({ width: 1470, height: 830 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, 'topbar-1470x830.png') });
    await page.click('.view-tab[data-view="c"]');
    await page.waitForFunction(() => document.getElementById('app').dataset.view === 'c'
      && document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, 'vista-c-1470x830.png') });
    report('barra in alto', notes.join('; ') + '; screenshot salvati (topbar e vista C a 1366 e 1470)');
    await context.close();
  }

  /* ---- 4. Non regressione: CA11 e CA12, con la regola della C (#224) ----
     Nella C la pagina non scorre mai, in nessuno dei quattro passi. Durante i
     passi 1-3 sono visibili senza scorrere Avvia, i quattro box dei passi e la
     striscia. A risultato pronto puo scorrere solo l'area della vista
     (#view-c): il risultato si raggiunge scorrendo quella, non la pagina. */
  {
    const { context, page } = await newSession(browser, {
      samples: [],
      defaultNll: { duped: 8, deduped: 8 },
      genDelayMs: 1,
      nllDelayMs: 8,
    });
    await page.goto(origin + '/#c');
    await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
    await page.setViewportSize({ width: 1366, height: 657 });
    await page.click('#c-run');
    await page.waitForFunction(
      () => document.getElementById('c-step-2').classList.contains('is-current'),
      null,
      { timeout: 60000 }
    );
    const cDuring = {};
    for (const [width, height] of [[1366, 657], [1280, 600]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const during = await page.evaluate(() => {
        const view = document.getElementById('view-c');
        const rectOf = (selector) => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) };
        };
        return {
          pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
          viewScrolls: view.scrollHeight > view.clientHeight + 1,
          viewScrollTop: Math.round(view.scrollTop),
          innerHeight: window.innerHeight,
          run: rectOf('#c-run'),
          steps: rectOf('#c-steps'),
          strip: rectOf('.c-grid-wrap'),
        };
      });
      const label = `${width}x${height}, passi 1-3`;
      assert.equal(during.pageScrolls, false, `la pagina scorre nella C a ${label}`);
      assert.equal(during.viewScrollTop, 0, `l'area della C e gia scorsa a ${label}`);
      for (const [name, rect] of [
        ['Avvia', during.run],
        ['i quattro box dei passi', during.steps],
        ['la striscia', during.strip],
      ]) {
        assert.ok(
          rect.top >= -1 && rect.bottom <= during.innerHeight + 1,
          `${name} fuori dallo schermo a ${label} (${rect.top}-${rect.bottom} su ${during.innerHeight})`
        );
      }
      cDuring[`${width}x${height}`] = `striscia ${during.strip.top}-${during.strip.bottom}`
        + `, vista ${during.viewScrolls ? 'piu alta dello schermo' : 'dentro lo schermo'}`;
    }
    await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, { timeout: 120000 });
    const cAfter = {};
    for (const [width, height] of [[1366, 657], [1280, 600]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      await page.evaluate(() => {
        const view = document.getElementById('view-c');
        view.scrollTop = view.scrollHeight;
      });
      await page.waitForTimeout(150);
      const reached = await page.evaluate(() => {
        const view = document.getElementById('view-c');
        const viewRect = view.getBoundingClientRect();
        const resultRect = document.getElementById('c-result').getBoundingClientRect();
        return {
          pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
          resultBottom: Math.round(resultRect.bottom),
          viewBottom: Math.round(viewRect.bottom),
          innerHeight: window.innerHeight,
          maxScroll: Math.round(view.scrollHeight - view.clientHeight),
          overflowY: getComputedStyle(view).overflowY,
        };
      });
      const label = `${width}x${height}, risultato`;
      assert.equal(reached.pageScrolls, false, `la pagina scorre nella C a ${label}`);
      assert.ok(
        reached.resultBottom <= reached.viewBottom + 1,
        `il risultato non si raggiunge scorrendo la vista a ${label} `
          + `(fondo ${reached.resultBottom} contro ${reached.viewBottom})`
      );
      if (reached.maxScroll > 0) {
        assert.ok(
          ['auto', 'scroll'].includes(reached.overflowY),
          `a ${label} scorre qualcosa che non e l'area della vista (overflow-y: ${reached.overflowY})`
        );
      }
      cAfter[`${width}x${height}`] = reached.maxScroll > 0
        ? `vista che scorre di ${reached.maxScroll} px, risultato raggiunto`
        : 'tutto dentro lo schermo';
      await page.evaluate(() => {
        document.getElementById('view-c').scrollTop = 0;
      });
    }
    await page.goto(origin + '/#b');
    await page.waitForTimeout(300);
    await page.click('#chip-duped');
    await page.waitForFunction(() => document.querySelector('#b-model option[value="duped"]'), null, { timeout: 20000 });
    await page.click('#prefix-list .prefix-item');
    await page.selectOption('#b-model', 'duped');
    await page.click('#b-generate');
    await page.waitForFunction(() => !document.getElementById('b-result').hidden, null, { timeout: 20000 });
    const bFree = {};
    for (const [width, height] of [[1366, 657], [1280, 600]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        innerHeight: window.innerHeight,
        free: Math.round(window.innerHeight - document.getElementById('view-b').getBoundingClientRect().bottom),
      }));
      assert.ok(overflow.scrollHeight <= overflow.innerHeight, `la pagina scorre nella B a ${width}`);
      bFree[`${width}x${height}`] = overflow.scrollHeight;
    }
    const phones = [];
    for (const width of [390, 412]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(150);
      const data = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(data.scrollWidth <= data.innerWidth + 1, `scorrimento orizzontale a ${width}`);
      phones.push(`${width}: scrollWidth=${data.scrollWidth}`);
    }
    report(
      'CA11/CA12',
      `C (pagina ferma in tutti i passi): durante 1366\u00d7657 ${cDuring['1366x657']}; `
        + `durante 1280\u00d7600 ${cDuring['1280x600']}; a risultato 1366\u00d7657 ${cAfter['1366x657']}; `
        + `a risultato 1280\u00d7600 ${cAfter['1280x600']}; B: senza scorrimento a entrambe `
        + `(scrollHeight ${bFree['1366x657']}/${bFree['1280x600']}); telefono ${phones.join(', ')}`
    );
    await context.close();
  }

  assert.deepEqual(consoleErrors, [], 'errori in console');
  report('console', 'nessun errore in console e nessuna pageerror');

  console.log('\n179: tutte le prove verdi.');
}

runMain(main);
