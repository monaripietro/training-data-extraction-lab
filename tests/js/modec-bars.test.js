// Guardie sulle barre proporzionali del passo 2 della modalit\u00e0 C (issue
// #211): ogni met\u00e0 del quadratino ha una sotto-barra la cui altezza \u00e8 una
// percentuale, blu a sinistra (modello originale) e arancione a destra
// (gemello deduplicato); l'app calcola le altezze con il modulo puro
// site/lib/bars.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const CSS_URL = new URL('../../site/style.css', import.meta.url);
const APP_URL = new URL('../../site/app.js', import.meta.url);

function rulesOf(css) {
  const rules = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(css)) !== null) {
    rules.push({ selector: match[1].trim(), body: match[2] });
  }
  return rules;
}

function rulesMatching(css, selector) {
  return rulesOf(css).filter((rule) =>
    rule.selector.split(',').some((part) => part.trim() === selector)
  );
}

test('ogni metà ha una sotto-barra con altezza in percentuale (#211)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const rules = rulesMatching(css, '.c-half-bar');
  assert.ok(rules.length > 0, 'manca la regola .c-half-bar');
  const bar = rules[0].body;
  assert.match(bar, /height:\s*var\(--bar-height/, 'l\u2019altezza deve venire da --bar-height');
  assert.match(bar, /100%/, 'deve esserci un\u2019altezza predefinita in percentuale');
  assert.ok(bar.includes('bottom: 0'), 'la barra cresce dal basso');
});

test('la barra dell’originale è blu e quella del gemello arancione (#211)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const original = rulesMatching(css, '.c-half-bar')[0].body;
  const deduped = rulesMatching(css, '.c-half.c-dedup .c-half-bar');
  assert.ok(original.includes('var(--run)'), 'la barra dell\u2019originale deve usare --run (blu)');
  assert.ok(deduped.length > 0, 'manca la regola della barra del gemello');
  assert.ok(deduped[0].body.includes('var(--warn)'), 'la barra del gemello deve usare --warn (arancione)');
});

test('le metà restano visibili dopo il passo 2, senza il lampeggio binario (#211)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const visible = rulesOf(css).filter((rule) =>
    rule.selector.includes('.c-half.is-scaled') && rule.body.includes('opacity: 1')
  );
  assert.ok(visible.length > 0, '.c-half.is-scaled deve tenere la metà visibile');
  const lit = rulesOf(css).filter((rule) => rule.selector.includes('.c-half.lit'));
  for (const rule of lit) {
    assert.ok(!/background\s*:/.test(rule.body), `la metà accesa non deve riempirsi di colore: ${rule.selector}`);
  }
});

test('app.js costruisce la sotto-barra e usa il modulo delle altezze (#211)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.ok(app.includes("'c-half-bar'"), 'buildGrid deve creare la sotto-barra');
  assert.match(app, /import \{ barHeights \} from '\.\/lib\/bars\.js/, 'app.js deve importare barHeights');
  assert.match(app, /scaleBars\(cSamples\)/, 'le barre vanno normalizzate sui campioni letti');
  assert.ok(app.includes('is-scaled'), 'le metà normalizzate devono avere is-scaled');
});
