// Guardie sulla striscia dei 100 testi della modalit\u00e0 C (issue #210): una sola
// riga a larghezza fissa, larga come la pagina e scorrevole in orizzontale,
// con celle di un'unica misura in tutti i passi (anche nel risultato) e
// trascinamento con il puntatore.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const CSS_URL = new URL('../../site/style.css', import.meta.url);
const APP_URL = new URL('../../site/app.js', import.meta.url);
const HTML_URL = new URL('../../site/index.html', import.meta.url);

function rulesOf(css) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css)) !== null) {
    rules.push({ selector: match[1].trim(), body: match[2] });
  }
  return rules;
}

function selectors(rule) {
  return rule.selector.split(',').map((part) => part.trim());
}

async function cssRules() {
  return rulesOf(await readFile(CSS_URL, 'utf-8'));
}

test('la griglia è una striscia flessibile, non una matrice (#210)', async () => {
  const rules = await cssRules();
  const grid = rules.filter((rule) => selectors(rule).includes('.c-grid'));
  assert.ok(grid.length > 0, 'manca la regola .c-grid');
  for (const rule of grid) {
    assert.ok(
      !rule.body.includes('grid-template-columns'),
      `la griglia non deve avere grid-template-columns: ${rule.selector}`
    );
  }
  const base = grid.find((rule) => rule.selector === '.c-grid');
  assert.ok(base, 'manca la regola base .c-grid');
  assert.ok(base.body.includes('display: flex'), '.c-grid deve essere flex');
  assert.ok(base.body.includes('flex-wrap: nowrap'), '.c-grid deve stare su una sola riga');
});

test('il contenitore scorre in orizzontale e non allarga la pagina (#210)', async () => {
  const rules = await cssRules();
  const wrap = rules.find((rule) => rule.selector === '.c-grid-wrap');
  assert.ok(wrap, 'manca la regola .c-grid-wrap');
  assert.ok(wrap.body.includes('overflow-x: auto'), '.c-grid-wrap deve avere overflow-x: auto');
  assert.ok(wrap.body.includes('width: 100%'), '.c-grid-wrap deve essere largo come la pagina');
  assert.ok(wrap.body.includes('min-width: 0'), '.c-grid-wrap non deve allargare la riga');
});

test('le celle hanno un’unica coppia larghezza/altezza (#210)', async () => {
  const rules = await cssRules();
  const cells = rules.filter((rule) =>
    selectors(rule).some((selector) =>
      selector === '.c-cell' || selector.endsWith(' .c-cell')
    )
  );
  const sized = cells.filter((rule) => /\bwidth\s*:/.test(rule.body));
  assert.ok(sized.length > 0, 'nessuna regola dà una larghezza alle celle');
  for (const rule of sized) {
    const width = rule.body.match(/\bwidth:\s*(\d+)px/);
    const height = rule.body.match(/\bheight:\s*(\d+)px/);
    assert.ok(width, `larghezza non in pixel: ${rule.selector}`);
    assert.ok(height, `manca l\u2019altezza in pixel: ${rule.selector}`);
    assert.equal(width[1], height[1], `cella non quadrata: ${rule.selector}`);
  }
});

test('nessuna regola del risultato cambia la misura delle celle (#210)', async () => {
  const rules = await cssRules();
  const done = rules.filter((rule) =>
    rule.selector.includes('#view-c.is-done') && rule.selector.includes('.c-cell')
  );
  for (const rule of done) {
    assert.ok(!/\bwidth\s*:/.test(rule.body), `il risultato allarga le celle: ${rule.selector}`);
    assert.ok(!/\bheight\s*:/.test(rule.body), `il risultato alza le celle: ${rule.selector}`);
  }
});

test('app.js trascina la striscia con il puntatore (#210)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.match(app, /grid\.addEventListener\('pointerdown'/, 'manca pointerdown sulla griglia');
  assert.match(app, /grid\.addEventListener\('pointermove'/, 'manca pointermove sulla griglia');
  assert.match(app, /wrap\.scrollLeft\s*=/, 'il trascinamento deve muovere scrollLeft');
  assert.match(app, /setupGridDrag\(\)/, 'init deve collegare il trascinamento');
});

test('grafico e riquadri stanno sotto la striscia, non di fianco (#210, revisione del 5/12)', async () => {
  const rules = await cssRules();
  const row = rules.find((rule) => rule.selector === '.c-live-row');
  assert.ok(row, 'manca la regola .c-live-row');
  assert.ok(
    row.body.includes('flex-direction: column'),
    'i riquadri devono impilarsi sotto la striscia, altrimenti la striscia si restringe'
  );
  assert.ok(row.body.includes('align-items: stretch'), '.c-live-row deve allargare i figli');
  for (const selector of ['.c-scatter-card', '.c-live-row .c-detail']) {
    const card = rules.find((rule) => rule.selector === selector);
    assert.ok(card, `manca la regola ${selector}`);
    assert.ok(
      !/flex:\s*0\s+0\s+\d/.test(card.body),
      `${selector} non deve avere una base in pixel: nella colonna sarebbe un’altezza`
    );
  }
  const view = rules.find((rule) => rule.selector === '#view-c');
  assert.ok(view, 'manca la regola #view-c');
  assert.ok(
    view.body.includes('scrollbar-gutter: stable'),
    'senza spazio riservato alla barra di scorrimento la striscia si restringe a risultato pronto'
  );
});

test('la striscia è raggiungibile da tastiera e resta dentro il suo contenitore (#210)', async () => {
  const html = await readFile(HTML_URL, 'utf-8');
  assert.match(
    html,
    /<div class="c-grid-wrap"[^>]*tabindex="0"/,
    'il contenitore che scorre deve essere raggiungibile da tastiera'
  );
  const wrap = html.match(/<div class="c-grid-wrap"[^>]*>([\s\S]*?)<div class="c-axis"/);
  assert.ok(wrap, 'contenitore della striscia non trovato');
  assert.ok(wrap[1].includes('id="c-grid"'), 'la griglia deve stare dentro il contenitore che scorre');
});
