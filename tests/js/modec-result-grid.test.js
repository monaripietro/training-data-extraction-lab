// Guardia per il commento di Pietro su #184: la matrice del risultato della
// modalità C deve restare grande come nelle fasi dal vivo (passi 1-3).
// Nessuna regola `#view-c.is-done` può ridimensionare griglia o celle.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const CSS_URL = new URL('../../site/style.css', import.meta.url);

function rulesOf(css) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css)) !== null) {
    rules.push({ selector: match[1].trim(), body: match[2] });
  }
  return rules;
}

test('la vista risultato non rimpicciolisce la griglia (#184)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const rules = rulesOf(css);
  const doneGrid = rules.filter((rule) =>
    rule.selector.includes('#view-c.is-done .c-grid')
  );
  const doneCell = rules.filter((rule) =>
    rule.selector.includes('#view-c.is-done .c-cell') && !rule.selector.includes('.c-mark')
  );
  for (const rule of doneGrid) {
    assert.ok(!rule.body.includes('grid-template-columns'), `ridimensiona le colonne: ${rule.selector}`);
  }
  for (const rule of doneCell) {
    assert.ok(!/\bwidth\s*:/.test(rule.body), `ridimensiona la cella: ${rule.selector}`);
  }
});

test('la griglia resta grande nelle fasi dal vivo (28px oltre 1200px)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  assert.match(css, /@media \(min-width: 1200px\)[\s\S]*?#view-c \.c-grid \{\s*grid-template-columns: repeat\(10, 28px\)/);
});

test('nel risultato: riquadro del testo a destra della griglia, top-10 sotto (#184)', async () => {
  const html = await readFile(new URL('../../site/index.html', import.meta.url), 'utf-8');
  const liveRow = html.match(/<div class="c-live-row">([\s\S]*?)<\/div>\s*<p class="c-current"/);
  assert.ok(liveRow, 'c-live-row non trovata');
  assert.ok(
    liveRow[1].indexOf('id="c-grid"') < liveRow[1].indexOf('id="c-detail"'),
    'il riquadro c-detail deve stare dopo la griglia dentro c-live-row'
  );
  const viewC = html.match(/<section class="view" id="view-c"[\s\S]*?<\/section>/);
  assert.ok(viewC, 'view-c non trovata');
  assert.ok(
    viewC[0].indexOf('id="c-live"') < viewC[0].indexOf('c-top-wrap'),
    'la lista "I 10 più sospetti" deve stare dopo la griglia (sotto)'
  );
});
