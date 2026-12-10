// Guardie sulla scala unica della modalità C viste dall'app (issue #228): il
// grafico disegna la soglia dei 10 e le tacche in perplessità, il riquadro del
// dettaglio colora le due barre come la striscia e stampa perplessità, l'elenco
// dei primi 10 non va a capo, e sotto i 1200 px il clic porta il riquadro in
// vista (#227, assorbito da #228).
//
// Sono guardie di testo: le prove vere, con il browser, sono in
// tests/e2e/layout-228.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const APP_URL = new URL('../../site/app.js', import.meta.url);
const CSS_URL = new URL('../../site/style.css', import.meta.url);
const HTML_URL = new URL('../../site/index.html', import.meta.url);

function rulesOf(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, ' ');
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

function functionSource(source, name) {
  const match = source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`));
  assert.ok(match, `funzione ${name} non trovata`);
  return match[0];
}

test('il grafico disegna la soglia dei 10 con la sua scritta (#228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const scatter = functionSource(app, 'renderCScatter');
  assert.ok(scatter.includes("class: 'c-scatter-threshold'"), 'manca la retta della soglia');
  assert.ok(
    scatter.includes("lineLabel('soglia dei 10 pi") && scatter.includes('sospetti'),
    'manca la scritta della soglia, o non e piu quella decisa nella issue'
  );
  assert.ok(
    scatter.includes("' c-scatter-threshold-label'"),
    'la scritta della soglia deve avere la sua classe'
  );
  assert.ok(
    scatter.includes('if (layout.threshold)'),
    'la soglia va disegnata solo quando i testi bastano a calcolarla'
  );
});

test('le scritte di diagonale e soglia stanno lungo la retta, ruotate (#228, revisione)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const scatter = functionSource(app, 'renderCScatter');
  assert.ok(
    scatter.includes('rotate(-45 ${anchor.x} ${anchor.y})'),
    'le scritte delle rette devono essere ruotate di -45 gradi sul loro punto'
  );
  assert.ok(
    scatter.includes("'text-anchor': 'end'"),
    'la scritta deve finire verso l alto a destra, non cominciare da li'
  );
  assert.ok(
    scatter.includes("' c-scatter-diagonal-label'"),
    'la scritta della diagonale deve avere la sua classe'
  );
  assert.ok(
    scatter.includes('x: region.x2 - 6,') && scatter.includes('y: region.y2 + 6,'),
    'la scritta della diagonale deve stare vicino all estremo in alto a destra'
  );
  assert.ok(
    scatter.includes('x: topEnd.x - 17,') && scatter.includes('y: topEnd.y + 17,'),
    'la scritta della soglia deve stare lungo la retta, un poco dentro l estremo in alto a destra'
  );
});

test('le tacche degli assi sono etichettate in perplessità (#228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const scatter = functionSource(app, 'renderCScatter');
  const labels = scatter.match(/\.textContent = formatPpl\(tick\.value\)/g) ?? [];
  assert.equal(labels.length, 2, `etichette delle tacche: ${labels.length}, attese due assi`);
  assert.ok(scatter.includes("'c-scatter-tick-label'"), 'manca lo stile delle etichette');
  assert.ok(
    !scatter.includes('logScale'),
    'la vecchia scala lineare non deve restare nel grafico'
  );
});

test('le scritte delle tacche sono leggibili e la soglia non e arancione (#228, revisione)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const labels = rulesMatching(css, '.c-scatter-tick-label');
  assert.ok(labels.length > 0, 'manca la regola .c-scatter-tick-label');
  const size = labels[0].body.match(/font-size:\s*(\d+(?:\.\d+)?)px/);
  assert.ok(size, 'la scritta della tacca non ha una dimensione in px');
  assert.ok(
    Number(size[1]) >= 13,
    `tacche di ${size[1]} px nel disegno: a schermo sono meno di 10 px e non si leggono in aula`
  );
  const threshold = rulesMatching(css, '.c-scatter-threshold');
  assert.ok(threshold.length > 0, 'manca la regola .c-scatter-threshold');
  assert.ok(
    threshold[0].body.includes('var(--text-2)'),
    'la soglia non deve usare il colore del gemello (--warn): nel grafico sembrerebbe '
      + 'riguardare il gemello'
  );
  const thresholdLabel = rulesMatching(css, '.c-scatter-threshold-label');
  assert.ok(thresholdLabel.length > 0, 'manca la regola .c-scatter-threshold-label');
  assert.ok(
    thresholdLabel[0].body.includes('var(--text-2)'),
    'la scritta della soglia deve avere lo stesso colore della retta'
  );
});

test('i titoli degli assi e la diagonale restano quelli di prima (#228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const html = await readFile(HTML_URL, 'utf-8');
  const scatter = functionSource(app, 'renderCScatter');
  assert.ok(scatter.includes('stessa sicurezza'), 'manca la scritta della diagonale');
  assert.ok(
    scatter.includes('Quanto se lo aspettava il gemello deduplicato'),
    'manca il titolo dell’asse orizzontale'
  );
  assert.ok(
    scatter.includes('Quanto se lo aspettava il modello originale'),
    'manca il titolo dell’asse verticale'
  );
  assert.match(
    html,
    /Pi\u00f9 un punto \u00e8 in basso a destra/,
    'il testo sopra il grafico deve restare valido'
  );
});

test('il dettaglio colora le due barre come la striscia (#228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const css = await readFile(CSS_URL, 'utf-8');
  assert.match(
    functionSource(app, 'cDetailBar'),
    /class: `c-detail-bar is-\$\{kind\}`/,
    'le due barre del dettaglio devono dire a quale modello appartengono'
  );
  const original = rulesMatching(css, '.c-detail-bar.is-original .c-exam-track i');
  assert.ok(original.length > 0, 'manca la regola della barra dell’originale');
  assert.ok(original[0].body.includes('var(--run)'), 'l’originale deve usare --run (blu)');
  const deduped = rulesMatching(css, '.c-detail-bar.is-deduped .c-exam-track i');
  assert.ok(deduped.length > 0, 'manca la regola della barra del gemello');
  assert.ok(deduped[0].body.includes('var(--warn)'), 'il gemello deve usare --warn (arancione)');
});

test('le barre del dettaglio usano la stessa scala del quadratino (#228)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const show = functionSource(app, 'showCSample');
  assert.match(
    show,
    /const range = cNllRange \?\? barRange\(/,
    'il dettaglio deve usare l’intervallo della corsa, non il massimo dei due valori'
  );
  assert.match(
    show,
    /cDetailBar\('Modello originale: perplessit\\u00e0', sample\.nllOriginal, range, 'original'\)/,
    'la barra dell’originale deve passare la NLL e la scala comune'
  );
  assert.match(
    show,
    /cDetailBar\('Gemello deduplicato: perplessit\\u00e0', sample\.nllDeduped, range, 'deduped'\)/,
    'la barra del gemello deve passare la NLL e la scala comune'
  );
  const detail = functionSource(app, 'cDetailBar');
  assert.ok(detail.includes('barPercent(nll, range)'), 'la larghezza deve venire da barPercent');
  assert.match(
    detail,
    /formatPpl\(Math\.exp\(nll\)\)/,
    'il numero accanto alla barra deve restare la perplessità, non la log-perplessità'
  );
});

test('nessuna voce dei primi 10 va a capo (#228)', async () => {
  const css = await readFile(CSS_URL, 'utf-8');
  const item = rulesMatching(css, '.c-top-item');
  assert.ok(item.length > 0, 'manca la regola .c-top-item');
  assert.match(item[0].body, /white-space:\s*nowrap/, 'la voce deve stare su una riga sola');
  const list = rulesMatching(css, '.c-top');
  assert.ok(list.length > 0, 'manca la regola .c-top');
  const minmax = list[0].body.match(/minmax\((\d+)px/);
  assert.ok(minmax, 'l’elenco deve avere colonne di larghezza minima');
  assert.ok(
    Number(minmax[1]) >= 176,
    `colonne troppo strette (${minmax[1]} px): una voce di «Testo 100 · rapporto 0,25» va a capo`
  );
});

test('sotto i 1200 px il clic porta il riquadro in vista (#227)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const show = functionSource(app, 'showCSample');
  assert.match(
    show,
    /matchMedia\('\(max-width: 1199px\)'\)\.matches/,
    'lo scorrimento deve valere solo sotto i 1200 px'
  );
  assert.match(
    show,
    /scrollIntoView\(\{ block: 'nearest', behavior: reduce \? 'auto' : 'smooth' \}\)/,
    'serve block: nearest, con behavior auto se l’utente riduce le animazioni'
  );
  assert.match(
    show,
    /matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/,
    'manca il rispetto di prefers-reduced-motion'
  );
});
