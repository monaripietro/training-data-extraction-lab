// Guardie sull’alert box della modalità B (issue #195): il testo non può
// sovrapporsi al pulsante «Leggi tutto» e deve poter riempire il box.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const css = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/style.css'),
  'utf-8'
);

function mediaBlocks(source, query) {
  const blocks = [];
  const marker = '@media (min-width: ' + query + ')';
  let cursor = 0;
  while (true) {
    const start = source.indexOf(marker, cursor);
    if (start === -1) {
      break;
    }
    const open = source.indexOf('{', start);
    let depth = 0;
    let end = open;
    for (; end < source.length; end += 1) {
      if (source[end] === '{') {
        depth += 1;
      } else if (source[end] === '}') {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      }
    }
    blocks.push(source.slice(open + 1, end));
    cursor = end;
  }
  return blocks;
}

function rule(block, selector) {
  const start = block.indexOf(selector);
  if (start === -1) {
    return null;
  }
  const open = block.indexOf('{', start);
  return block.slice(open + 1, block.indexOf('}', open));
}

function allRules(source, selector) {
  const bodies = [];
  let cursor = 0;
  while (true) {
    const start = source.indexOf(selector, cursor);
    if (start === -1) {
      break;
    }
    const open = source.indexOf('{', start);
    const close = source.indexOf('}', open);
    bodies.push(source.slice(open + 1, close));
    cursor = close;
  }
  return bodies;
}

test('a 1200px il paragrafo dell’alert box può restringersi e riempire il box', () => {
  const blocks = mediaBlocks(css, '1200px');
  assert.ok(blocks.length > 0, 'nessun blocco @media (min-width: 1200px) in style.css');
  const bodies = blocks.map((block) => rule(block, '.alert-body p')).filter(Boolean);
  assert.ok(bodies.length > 0, 'manca la regola .alert-body p nei blocchi a 1200px');
  for (const body of bodies) {
    assert.ok(body.includes('min-width: 0'), '.alert-body p deve avere min-width: 0');
    assert.ok(!body.includes('white-space: nowrap'), '.alert-body p non deve restare su una riga sola');
  }
});

test('nessun pulsante Leggi tutto posizionato in modo assoluto', () => {
  const bodies = allRules(css, '.alert-more');
  assert.ok(bodies.length > 0, 'manca la regola .alert-more in style.css');
  for (const body of bodies) {
    assert.ok(!body.includes('position: absolute'), '.alert-more non deve usare position: absolute');
  }
});

test('la vista B (confronto) non usa più .c-top come contenitore (#198)', () => {
  const html = readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/index.html'),
    'utf-8'
  );
  const viewB = html.match(/<section class="view" id="view-b"[\s\S]*?<\/section>/);
  assert.ok(viewB, 'view-b non trovata');
  assert.ok(
    !viewB[0].includes('class="c-top"'),
    'view-b non deve contenere elementi con classe c-top (grid della top-10 di C)'
  );
  assert.ok(viewB[0].includes('class="compare-head"'), 'manca il contenitore compare-head');
});

test('il contenitore compare-head è una riga flessibile e l\'alert box è a tutta larghezza', () => {
  const head = allRules(css, '.compare-head').join('\n');
  assert.ok(head.includes('display: flex'), '.compare-head deve essere flex');
  const alertInHead = allRules(css, '.compare-head .alert-box').join('\n');
  assert.ok(alertInHead.includes('flex: 1 1 100%'), 'l\'alert box nel confronto deve occupare tutta la riga');
});

test('a 1200px il pulsante Leggi tutto resta nascosto', () => {
  const blocks = mediaBlocks(css, '1200px');
  assert.ok(blocks.length > 0, 'nessun blocco @media (min-width: 1200px) in style.css');
  for (const block of blocks) {
    assert.ok(
      !block.includes('.has-more .alert-more'),
      'il blocco a 1200px non deve mostrare .has-more .alert-more'
    );
    const more = rule(block, '.alert-more');
    if (more !== null) {
      assert.ok(more.includes('display: none'), '.alert-more deve avere display: none a 1200px');
    }
  }
});

test('il box del commento sta nel confronto, dopo l\'avviso (#204)', () => {
  const html = readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/index.html'),
    'utf-8'
  );
  const head = html.match(/<div class="compare-head">([\s\S]*?)<\/div>\s*<div class="compare">/);
  assert.ok(head, 'compare-head non trovato');
  const alertAt = head[1].indexOf('id="b-compare-alert"');
  const commentAt = head[1].indexOf('id="b-compare-comment"');
  assert.ok(alertAt !== -1, 'manca #b-compare-alert');
  assert.ok(commentAt !== -1, 'manca #b-compare-comment');
  assert.ok(alertAt < commentAt, 'il commento deve venire dopo la provenienza');
});

test('il box del commento occupa la riga e non è posizionato', () => {
  const bodies = allRules(css, '.comment-box');
  assert.ok(bodies.length > 0, 'manca la regola .comment-box in style.css');
  for (const body of bodies) {
    assert.ok(!body.includes('position: absolute'), '.comment-box non deve usare position: absolute');
  }
  const first = bodies[0];
  assert.ok(first.includes('flex: 1 1 100%'), '.comment-box deve occupare tutta la riga');
});

test('a 1200px il commento resta allineato in alto e il suo corpo non va in riga', () => {
  const blocks = mediaBlocks(css, '1200px');
  const bodies = blocks.map((block) => rule(block, '.comment-box')).filter(Boolean);
  assert.ok(bodies.length > 0, 'manca la regola .comment-box nei blocchi a 1200px');
  for (const body of bodies) {
    assert.ok(body.includes('align-items: flex-start'), '.comment-box deve restare in alto');
  }
  assert.ok(
    blocks.every((block) => !block.includes('.comment-body')),
    'il corpo del commento non deve diventare una riga flex a 1200px'
  );
});
