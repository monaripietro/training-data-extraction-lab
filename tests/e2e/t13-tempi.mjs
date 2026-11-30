// T13 (issue #167): durata di un'esecuzione predefinita della modalità C con i
// modelli VERI da Hugging Face, in q8 e fp32, divisa per passo, in Chromium
// senza interfaccia su WASM. Scarica i modelli Xenova/pythia-70m e -deduped.
//
//   node tests/e2e/t13-tempi.mjs [variante] [--senza-animazioni]
//     (variante predefinita: entrambe, q8 prima; --senza-animazioni misura
//     con prefers-reduced-motion, cioè senza animazioni)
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

async function runVariant(browser, origin, variant, withoutAnimations) {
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
  await page.click('#c-run');
  await page.waitForFunction(() => !document.getElementById('c-result').hidden, null, {
    timeout: TIMEOUT_MS,
    polling: POLL_MS,
  });
  const summary = await page.textContent('#c-summary');
  const log = await page.evaluate(() => globalThis.__announcements);
  const timeOf = (prefix) => log.find((entry) => entry.text.startsWith(prefix))?.t ?? null;
  const start = timeOf('Passo 1');
  const end1 = timeOf('Passo 2');
  const end2 = timeOf('Passo 3');
  const end3 = timeOf('Passo 4');
  const seconds = (from, to) => (to && from ? `${((to - from) / 1000).toFixed(1)} s` : '—');
  const loads = log.filter((entry) => entry.text.startsWith('Carico'));
  console.log(`  ${variant}${withoutAnimations ? ' (senza animazioni)' : ' (con animazioni)'}: ${summary}`);
  console.log(`    Passo 1 Genera: ${seconds(start, end1)}`);
  console.log(`    Passo 2 Ordina: ${seconds(end1, end2)}`);
  console.log(`    Passo 3 Verifica: ${seconds(end2, end3)}`);
  console.log(`    Passo 4 Risultato: resa immediata dopo il passo 3`);
  console.log(`    Totale esecuzione (compresi i caricamenti dei modelli): ${seconds(start, end3)}`);
  for (const load of loads) {
    console.log(`    caricamento: ${load.text}`);
  }
  await context.close();
  return { variant, withoutAnimations, summary, marks: { start, end1, end2, end3 }, log };
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== '--senza-animazioni');
  const withoutAnimations = process.argv.includes('--senza-animazioni');
  const variants = args.length > 0 ? args : ['q8', 'fp32'];
  const server = await startServer();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  console.log('T13: esecuzione predefinita della modalità C con i modelli veri, WASM in Chromium senza interfaccia.');
  const results = [];
  for (const variant of variants) {
    console.log(`\n== variante ${variant}${withoutAnimations ? ' senza animazioni' : ''}`);
    results.push(await runVariant(browser, origin, variant, withoutAnimations));
  }
  await browser.close();
  server.close();
  console.log('\nEsiti:');
  for (const result of results) {
    console.log(`  ${result.variant}${result.withoutAnimations ? ' (senza animazioni)' : ''}: ${result.summary}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
