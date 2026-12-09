// Guardie sulle barre proporzionali del passo 2 della modalità C (issue
// #211): ogni metà del quadratino ha una sotto-barra la cui altezza è una
// percentuale su scala comune ai due modelli, blu a sinistra (modello
// originale) e arancione a destra (gemello deduplicato); l'app calcola le
// altezze con il modulo puro site/lib/bars.js, una lettura alla volta.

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
  assert.match(bar, /height:\s*var\(--bar-height/, 'l’altezza deve venire da --bar-height');
  assert.match(bar, /100%/, 'deve esserci un’altezza predefinita in percentuale');
  assert.ok(bar.includes('bottom: 0'), 'la barra cresce dal basso');
});

test('la barra dell’originale è blu e quella del gemello arancione (#211)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const original = rulesMatching(css, '.c-half-bar')[0].body;
  const deduped = rulesMatching(css, '.c-half.c-dedup .c-half-bar');
  assert.ok(original.includes('var(--run)'), 'la barra dell’originale deve usare --run (blu)');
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

test('app.js costruisce la sotto-barra e usa la scala comune (#211, #228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.ok(app.includes("'c-half-bar'"), 'buildGrid deve creare la sotto-barra');
  assert.match(
    app,
    /import \{ barPercent, barRange \} from '\.\/lib\/bars\.js/,
    'app.js deve importare barPercent e barRange'
  );
  assert.ok(!app.includes('barHeight('), 'la vecchia barHeight lineare non deve restare');
  assert.match(
    app,
    /function applyBarHeights\(\)[\s\S]*?barRange\(/,
    'applyBarHeights deve calcolare la scala comune sui due modelli'
  );
  assert.match(
    app,
    /applyBarHeight\(cell\.querySelector\('\.c-half\.c-orig'\), barPercent\(sample\.nllOriginal, cNllRange\)\)/,
    'l’altezza del quadratino deve venire da barPercent sulla scala comune'
  );
  assert.ok(app.includes('is-scaled'), 'le metà con barra devono avere is-scaled');
});

test('le barre compaiono a ogni lettura, non tutte alla fine (#211)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const calls = app.match(/applyBarHeights\(\);/g) ?? [];
  assert.equal(calls.length, 2, `attese due chiamate dal vivo, trovate ${calls.length}`);
  assert.ok(
    !app.includes('scaleBars('),
    'la vecchia normalizzazione a fine passo 2 non deve restare'
  );
  assert.match(
    app,
    /classList\.add\('lit'\);\s*\n\s*applyBarHeights\(\);/,
    'la barra va applicata subito dopo la lettura della metà'
  );
});

test('la legenda del passo 2 dice colore e altezza (#211)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const html = await readFile(HTML_URL, 'utf-8');
  const legend = html.match(/<p[^>]*id="c-bar-legend"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(legend, 'manca #c-bar-legend in index.html');
  assert.match(legend[0], /hidden/, 'la legenda parte nascosta');
  assert.match(legend[1], /blu/i, 'la legenda deve dire il colore dell’originale');
  assert.match(legend[1], /arancione/i, 'la legenda deve dire il colore del gemello');
  assert.match(legend[1], /se lo aspettava/i, 'la legenda deve dire cosa significa l’altezza');
  assert.match(
    app,
    /c-bar-legend'\)\.hidden = step !== 2/,
    'la legenda si vede solo al passo 2'
  );
});
