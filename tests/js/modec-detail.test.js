// Guardie sul riquadro di dettaglio della modalità C (issue #223): il clic su
// un quadratino deve aprire il campione ordinato, che ha perplessità, rapporto
// e posizione, e i numeri non finiti non devono diventare «NaN».

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { formatPpl } from '../../site/lib/suspicion.js';

const APP = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/app.js'),
  'utf-8'
);

function functionSource(name) {
  const match = APP.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`));
  assert.ok(match, `funzione ${name} non trovata in app.js`);
  return match[0];
}

test('il clic sul quadratino usa il campione ordinato (#223)', () => {
  const buildGrid = functionSource('buildGrid');
  assert.ok(
    buildGrid.includes('cRanked'),
    'buildGrid deve cercare il campione in cRanked'
  );
  assert.match(
    buildGrid,
    /cRanked\??\.find\(\(entry\) => entry\.index === sampleIndex\)/,
    'buildGrid deve prendere il campione ordinato per indice'
  );
  assert.ok(
    buildGrid.includes('showCSample(sample, sample.position)'),
    'la posizione deve venire dal campione ordinato'
  );
  assert.ok(
    !buildGrid.includes('cSamples[sampleIndex]'),
    'il clic non deve passare il campione grezzo a showCSample'
  );
});

test('il dettaglio legge perplessità e rapporto dal campione ordinato (#223)', () => {
  const show = functionSource('showCSample');
  assert.ok(show.includes('perplexityOriginal'), 'manca la perplessità dell\u2019originale');
  assert.ok(show.includes('perplexityDeduped'), 'manca la perplessità del gemello');
  assert.ok(show.includes('sample.score'), 'manca il rapporto');
  assert.ok(show.includes('sample.verified'), 'manca l\u2019esito della verifica');
});

test('app.js usa il formatPpl del modulo, senza copia locale (#223)', () => {
  assert.ok(
    APP.includes("from './lib/suspicion.js?v=dev'") && APP.includes('formatPpl'),
    'formatPpl deve arrivare da lib/suspicion.js'
  );
  assert.ok(
    !/const formatPpl\s*=\s*\(/.test(APP),
    'app.js non deve avere una copia locale di formatPpl'
  );
});

test('formatPpl non mostra numeri inventati (#223)', () => {
  assert.equal(formatPpl(7.389), '7,4');
  assert.equal(formatPpl(Number.NaN), '\u2014');
  assert.equal(formatPpl(Number.POSITIVE_INFINITY), '\u2014');
  assert.equal(formatPpl(undefined), '\u2014');
});

test('cRanked viene azzerato all\u2019avvio di una nuova esecuzione (#223)', () => {
  assert.match(
    APP,
    /cSamples = \[\];\s*\n\s*cRanked = null;/,
    'runModeC deve azzerare cRanked prima di generare'
  );
});

test('le prove della C non cercano i quadratini con [title] (#224)', () => {
  const e2e = readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../e2e/modalita-c.mjs'),
    'utf-8'
  );
  assert.ok(
    !e2e.includes('[title="Testo'),
    'a risultato pronto renderModeCResult riscrive title e aria-label di ogni cella con '
      + 'cSampleLabel: un selettore [title="Testo N"] scade al passo 4. Usa '
      + '[aria-label^="Testo N,"]'
  );
});
