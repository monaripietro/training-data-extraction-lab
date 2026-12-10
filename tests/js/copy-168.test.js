// Guardie sui testi della revisione copy (issue #168): sinonimi vietati, cache
// dei modelli non promessa, versione della libreria coerente nella verifica di
// rete, apostrofo tipografico nella guida.
//
// Le prove vere con il browser sono in tests/e2e/*.mjs; qui si controllano i
// file, così i testi non tornano indietro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { TOUR_STEPS } from '../../site/lib/tour.js';
import { TRANSFORMERS_VERSION } from '../../site/lib/models.js';

const INDEX_URL = new URL('../../site/index.html', import.meta.url);
const GUIDE_URL = new URL('../../site/guida.html', import.meta.url);
const NETCHECK_URL = new URL('../../site/netcheck.html', import.meta.url);

test('i testi del tour non usano più i sinonimi scartati (#168)', () => {
  const texts = TOUR_STEPS.map((step) => step.text).join(' ');
  for (const vietato of ['metriche', 'inizi giusti', 'poi restano nella cache']) {
    assert.equal(
      texts.includes(vietato),
      false,
      `il tour non deve più dire «${vietato}»`
    );
  }
  const variante = TOUR_STEPS.find((step) => step.targetId === 'variant-seg');
  assert.match(
    variante.text,
    /20 voci ne riproduce 13/,
    'il passo della variante deve usare il numero della prova (13 su 20 in q8)'
  );
});

test('la pagina Inizio non promette la cache e dice quante voci ci sono (#168)', async () => {
  const html = await readFile(INDEX_URL, 'utf-8');
  assert.equal(
    html.includes('poi restano'),
    false,
    'la cache del browser non è garantita: non va promessa'
  );
  assert.equal(
    html.includes('In aula conviene'),
    false,
    'la pagina Inizio parla a tutti: niente «in aula»'
  );
  assert.equal(
    html.includes('16 prefissi pronti'),
    false,
    'le voci sono 22: 16 prefissi e 6 controlli'
  );
  assert.ok(
    html.includes('16 prefissi e 6 controlli'),
    'la pagina Inizio deve dire quante voci ci sono davvero'
  );
  assert.equal(
    html.includes('modello di file'),
    false,
    '«modello di file» è un calco: si dice «file di esempio»'
  );
  assert.ok(
    html.includes('riceve gli ID dei token'),
    'in vista B gli ID vanno spiegati come ID dei token'
  );
});

test('la guida non ha apostrofi dritti fuori dal codice (#168)', async () => {
  const html = await readFile(GUIDE_URL, 'utf-8');
  const senzaScript = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.equal(
    senzaScript.includes("'"),
    false,
    'nella guida l’apostrofo è tipografico (’), tranne dentro <script>'
  );
  assert.equal(
    html.includes('modello di file'),
    false,
    'anche nella guida «file di esempio», non «modello di file»'
  );
});

test('la verifica di rete prova la stessa versione di Transformers.js del lab (#168)', async () => {
  const netcheck = await readFile(NETCHECK_URL, 'utf-8');
  const match = netcheck.match(/@huggingface\/transformers@([0-9.]+)\/package\.json/);
  assert.ok(match, 'manca la costante JSDELIVR_PROBE');
  assert.equal(
    match[1],
    TRANSFORMERS_VERSION,
    'la verifica di rete deve provare la versione che il lab carica davvero'
  );
  assert.equal(
    netcheck.includes('capo progetto'),
    false,
    'netcheck parla a chi prepara il laboratorio: niente ruoli interni del progetto'
  );
});

test('la legenda delle barre dice l’ordine, non solo il colore (#168)', async () => {
  const html = await readFile(INDEX_URL, 'utf-8');
  const legend = html.match(/<p class="hint c-bar-legend"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(legend, 'manca la legenda delle barre della C');
  assert.match(legend[1], /la prima, blu/, 'la legenda deve dire quale barra viene prima');
  assert.match(legend[1], /la seconda, arancione/, 'e quale viene dopo');
  assert.equal(legend[1].includes('Barra bassa'), false, '«barra corta»: «bassa» era ambiguo');
});

test('i link verso altre pagine aprono una nuova finestra (#168)', async () => {
  const html = await readFile(INDEX_URL, 'utf-8');
  for (const match of html.matchAll(/<a\b[^>]*href="(guida\.html[^"]*)"[^>]*>/g)) {
    assert.match(match[0], /target="_blank"/, `il link «${match[1]}» deve aprirsi in una nuova finestra`);
    assert.match(match[0], /rel="noopener noreferrer"/, `il link «${match[1]}» vuole rel="noopener noreferrer"`);
  }
});
