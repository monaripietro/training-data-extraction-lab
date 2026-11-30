// T13 (issue #167): durata di un'esecuzione predefinita della modalità C con i
// modelli VERI da Hugging Face, in q8 e fp32, divisa per passo, in Chromium
// senza interfaccia su WASM. Scarica i modelli Xenova/pythia-70m e -deduped.
//
//   node tests/e2e/t13-tempi.mjs [variante] [--senza-animazioni] [--ripetuti]
//     (variante predefinita: entrambe, q8 prima; --senza-animazioni misura
//     con prefers-reduced-motion, cioè senza animazioni; --ripetuti fa tre
//     esecuzioni di fila sulla stessa pagina, con il campionamento visivo)
//
// Il sito viene servito in locale su loopback; il file delle impronte è quello
// vero del repository. La conferma finale resta di Pietro sul suo portatile.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const SITE = fileURLToPath(new URL('../../site', import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const POLL_MS = 250;
const TIMEOUT_MS = 20 * 60 * 1000;

function startServer() {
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function readState(page) {
  return page.evaluate(() => ({
    step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
    c1: document.querySelector('#c-step-1 .c-step-count')?.textContent ?? '',
    c2: document.querySelector('#c-step-2 .c-step-count')?.textContent ?? '',
    c3: document.querySelector('#c-step-3 .c-step-count')?.textContent ?? '',
    resultHidden: document.getElementById('c-result').hidden,
    status: document.getElementById('c-status').textContent,
  }));
}

const distinctValues = (values) => {
  const set = new Set(values.filter((value) => value >= 1 && value <= 99));
  return set.size;
};

async function runVariant(browser, origin, variant, withoutAnimations, runs = 1) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 657 },
    ...(withoutAnimations ? { reducedMotion: 'reduce' } : {}),
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log(`  pageerror: ${error.message}`));
  await page.addInitScript(() => {
    globalThis.__announcements = [];
    document.addEventListener('DOMContentLoaded', () => {
      const node = document.getElementById('c-status');
      const push = (text) => {
        if (text) {
          globalThis.__announcements.push({ text, t: Date.now() });
        }
      };
      new MutationObserver((records) => {
        for (const record of records) {
          for (const added of record.addedNodes) {
            push(added.textContent);
          }
        }
      }).observe(node, { childList: true, characterData: true, subtree: true });
    });
  });
  await page.goto(`${origin}/#c`);
  await page.waitForFunction(() => document.getElementById('c-fp-status').textContent === 'File delle impronte pronto.');
  await page.click(`#variant-seg button[data-variant="${variant}"]`);
  const runResults = [];
  for (let run = 1; run <= runs; run += 1) {
    if (run > 1) {
      await page.waitForFunction(() => !document.getElementById('c-run').disabled, null, { timeout: TIMEOUT_MS, polling: POLL_MS });
      await page.click('#c-run');
      const startState = await page.evaluate(() => ({
        cells: document.querySelectorAll('#c-grid .c-cell').length,
        natural: Array.from(document.querySelectorAll('#c-grid .c-cell'))
          .every((cell, index) => Number(cell.getAttribute('title').match(/Testo (\d+)/)[1]) === index + 1),
        transforms: Array.from(document.querySelectorAll('#c-grid .c-cell')).filter((cell) => cell.style.transform).length,
        animations: document.getElementById('view-c').getAnimations({ subtree: true }).length,
        count: document.getElementById('c-live-count').textContent,
      }));
      console.log(`    avvio ${run}: ${startState.cells} celle, ordine naturale ${startState.natural ? 's\u00ec' : 'no'}, ${startState.transforms} transform in linea, ${startState.animations} animazioni attive, contatore "${startState.count}"`);
    } else {
      await page.click('#c-run');
    }
    const samples = [];
    const sampler = setInterval(async () => {
      try {
        samples.push(await page.evaluate(() => ({
          step: document.querySelector('#view-c .c-step.is-current .c-step-name')?.textContent ?? '',
          c1: Number(document.querySelector('#c-step-1 .c-step-count').textContent.split('/')[0]),
          c3: Number(document.querySelector('#c-step-3 .c-step-count').textContent.split('/')[0]),
          duped: document.querySelector('#c-live-labels .c-live-label.c-duped .c-live-state')?.textContent ?? '',
          dedup: document.querySelector('#c-live-labels .c-live-label.c-deduped .c-live-state')?.textContent ?? '',
        })));
      } catch {
        // pagina chiusa
      }
    }, 250);
    const before = await page.evaluate(() => globalThis.__announcements.length);
    await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, {
      timeout: TIMEOUT_MS,
      polling: POLL_MS,
    });
    clearInterval(sampler);
    const summary = await page.textContent('#c-summary');
    const log = (await page.evaluate(() => globalThis.__announcements)).slice(before);
    const timeOf = (prefix) => log.find((entry) => entry.text.startsWith(prefix))?.t ?? null;
    const start = timeOf('Passo 1');
    const end1 = timeOf('Passo 2');
    const end2 = timeOf('Passo 3');
    const end3 = timeOf('Passo 4');
    const seconds = (from, to) => (to && from ? `${((to - from) / 1000).toFixed(1)} s` : '\u2014');
    const testoCount = (states) => distinctValues(states
      .map((state) => Number((state.match(/testo (\d+)\/100/) ?? [])[1] ?? 0)));
    const observed = {
      step1: distinctValues(samples.filter((s) => s.step === '1 Genera').map((s) => s.c1)),
      step2Orig: testoCount(samples.filter((s) => s.step === '2 Ordina').map((s) => s.duped)),
      step2Dedup: testoCount(samples.filter((s) => s.step === '2 Ordina').map((s) => s.dedup)),
      step3: distinctValues(samples.filter((s) => s.step === '3 Verifica').map((s) => s.c3)),
    };
    const loads = log.filter((entry) => entry.text.startsWith('Carico'));
    console.log(`  ${variant}${withoutAnimations ? ' (senza animazioni)' : ' (con animazioni)'}${runs > 1 ? `, esecuzione ${run}` : ''}: ${summary}`);
    console.log(`    Passo 1 Genera: ${seconds(start, end1)} \u00b7 ${observed.step1} valori intermedi del contatore (campione 250 ms)`);
    console.log(`    Passo 2 Ordina: ${seconds(end1, end2)} \u00b7 met\u00e0 originali ${observed.step2Orig} valori, deduplicate ${observed.step2Dedup} valori`);
    console.log(`    Passo 3 Verifica: ${seconds(end2, end3)} \u00b7 ${observed.step3} valori intermedi del contatore`);
    console.log(`    Passo 4 Risultato: resa immediata dopo il passo 3`);
    console.log(`    Totale esecuzione (compresi i caricamenti dei modelli): ${seconds(start, end3)}`);
    for (const load of loads) {
      console.log(`    caricamento: ${load.text}`);
    }
    runResults.push({ variant, withoutAnimations, summary, observed, marks: { start, end1, end2, end3 }, log });
  }
  await context.close();
  return runResults;
}

async function main() {
  const argv = process.argv.slice(2);
  const withoutAnimations = argv.includes('--senza-animazioni');
  const repeated = argv.includes('--ripetuti') ? 3 : 1;
  const args = argv.filter((arg) => arg !== '--senza-animazioni' && arg !== '--ripetuti');
  const variants = args.length > 0 ? args : ['q8', 'fp32'];
  const server = await startServer();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  console.log('T13: esecuzione predefinita della modalit\u00e0 C con i modelli veri, WASM in Chromium senza interfaccia.');
  const results = [];
  for (const variant of variants) {
    console.log(`\n== variante ${variant}${withoutAnimations ? ' senza animazioni' : ''}${repeated > 1 ? `, ${repeated} esecuzioni di fila sulla stessa pagina` : ''}`);
    results.push(...await runVariant(browser, origin, variant, withoutAnimations, repeated));
  }
  await browser.close();
  server.close();
  console.log('\nEsiti:');
  for (const [index, result] of results.entries()) {
    console.log(`  ${result.variant}${result.withoutAnimations ? ' (senza animazioni)' : ''}${results.length > 1 ? `, esecuzione ${index + 1}` : ''}: ${result.summary} \u00b7 passo 1 ${result.observed.step1} valori, passo 2 ${result.observed.step2Orig}/${result.observed.step2Dedup} valori, passo 3 ${result.observed.step3} valori`);
  }
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
