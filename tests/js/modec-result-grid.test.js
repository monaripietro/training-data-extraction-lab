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

test('selezione illuminata: showCSample illumina la cella del campione (#197)', async () => {
  const appJs = await readFile(new URL('../../site/app.js', import.meta.url), 'utf-8');
  const fn = appJs.match(/function showCSample\([\s\S]*?\n\}/);
  assert.ok(fn, 'showCSample non trovata in app.js');
  assert.ok(fn[0].includes("remove('is-selected')"), 'showCSample deve togliere is-selected dalle altre celle');
  assert.ok(fn[0].includes("add('is-selected')"), 'showCSample deve aggiungere is-selected alla cella del campione');
});

test('il riquadro c-detail non collassa: min-height dichiarata (#197)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const rule = css.match(/\.c-live-row \.c-detail \{([^}]*)\}/);
  assert.ok(rule, 'manca la regola .c-live-row .c-detail');
  assert.match(rule[1], /min-height:\s*\d+px/, 'c-detail deve avere una min-height');
});

test('i box della top-10 hanno tutti la stessa altezza (#197)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const top = css.match(/(?:^|\n)\.c-top \{([^}]*)\}/);
  assert.ok(top, 'manca la regola .c-top');
  assert.ok(top[1].includes('grid-auto-rows: 1fr'), '.c-top deve avere grid-auto-rows: 1fr');
  const item = css.match(/(?:^|\n)\.c-top-item \{([^}]*)\}/);
  assert.ok(item && item[1].includes('height: 100%'), '.c-top-item deve avere height: 100%');
});

test('la tabella della C scorre dentro il suo contenitore (#224)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const rule = rulesOf(css).find((item) => item.selector.endsWith('#c-table-holder'));
  assert.ok(rule, 'manca la regola #c-table-holder');
  assert.match(
    rule.body,
    /overflow-x:\s*auto/,
    'la tabella deve scorrere dentro #c-table-holder, altrimenti sul telefono scorre la pagina (CA12)'
  );
});

test('esiste lo stile di selezione della cella (#197)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  assert.match(css, /\.c-cell\.is-selected \{[^}]*outline:/, 'manca .c-cell.is-selected con outline');
});

function mediaBlocks(css, query) {
  const blocks = [];
  let index = css.indexOf(query);
  while (index !== -1) {
    const open = css.indexOf('{', index);
    if (open === -1) {
      break;
    }
    let depth = 1;
    let cursor = open + 1;
    while (cursor < css.length && depth > 0) {
      if (css[cursor] === '{') {
        depth += 1;
      } else if (css[cursor] === '}') {
        depth -= 1;
      }
      cursor += 1;
    }
    blocks.push({ selector: css.slice(index, open).trim(), body: css.slice(open + 1, cursor - 1) });
    index = css.indexOf(query, cursor);
  }
  return blocks;
}

test('sotto i 599px il riquadro del testo torna all\u2019altezza naturale (#206)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const blocks = mediaBlocks(css, '@media (max-width: 599px)');
  assert.ok(blocks.length > 0, 'manca il blocco @media (max-width: 599px)');
  const rules = blocks.flatMap((block) => rulesOf(block.body));
  const rule = rules.find((item) => item.selector === '.c-live-row .c-detail');
  assert.ok(rule, 'manca la regola .c-live-row .c-detail nel blocco @media (max-width: 599px)');
  assert.match(
    rule.body,
    /flex:\s*0\s+0\s+auto|flex-basis:\s*auto/,
    'la base del riquadro deve essere auto: nessuna altezza fissa di 320px'
  );
});
