// Guardie su D14 (issue #230) viste dalla pagina: registro solo in modalità
// avanzata, interruttore nel piè di pagina di Inizio, nessun avviso alla
// chiusura senza modalità avanzata, «Copia il risultato per la classe» nella C.
//
// Sono guardie di testo su index.html e app.js: le prove vere, con il browser,
// sono in tests/e2e/registro-d14.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const APP_URL = new URL('../../site/app.js', import.meta.url);
const HTML_URL = new URL('../../site/index.html', import.meta.url);

function functionSource(source, name) {
  const match = source.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}`));
  assert.ok(match, `funzione ${name} non trovata`);
  return match[0];
}

test('il pulsante Registro nasce nascosto e compare solo in modalità avanzata (#230)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const html = await readFile(HTML_URL, 'utf-8');
  assert.match(
    html,
    /<button type="button" class="btn" id="open-log" hidden>/,
    'in index.html il pulsante del registro deve nascere con hidden'
  );
  assert.ok(
    functionSource(app, 'setTrainerToolsVisibility')
      .includes("document.getElementById('open-log').hidden = !advancedMode;"),
    'setTrainerToolsVisibility deve mostrare il registro solo in modalità avanzata'
  );
  assert.ok(
    !html.includes("id=\"adv-switch\""),
    'il pannello del registro non deve più ospitare l’interruttore'
  );
});

test('l’interruttore sta nel piè di pagina di Inizio e nel pannello del telefono (#230)', async () => {
  const html = await readFile(HTML_URL, 'utf-8');
  for (const id of ['adv-switch-footer', 'adv-switch-menu']) {
    const match = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
    assert.ok(match, `manca l’interruttore #${id}`);
    assert.match(match[0], /class="adv-switch"/, `#${id} deve avere la classe adv-switch`);
    assert.match(match[0], /role="switch"/, `#${id} deve essere un interruttore`);
    assert.match(match[0], /aria-checked="false"/, `#${id} parte spento`);
  }
  const footerSwitch = html.indexOf('id="adv-switch-footer"');
  const footer = html.indexOf('class="inizio-footer"');
  assert.ok(footer > 0 && footerSwitch > footer, 'l’interruttore deve stare nel piè di pagina di Inizio');
});

test('il pannello del registro si apre solo in modalità avanzata (#230)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.match(
    functionSource(app, 'openLogDrawer'),
    /if \(!advancedMode\) \{\s*\n\s*return;/,
    'openLogDrawer deve fermarsi senza modalità avanzata'
  );
  assert.match(
    functionSource(app, 'setAdvancedMode'),
    /if \(!active && !document\.getElementById\('drawer'\)\.hidden\) \{\s*\n\s*closeLogDrawer\(\);/,
    'spegnendo la modalità avanzata il pannello deve chiudersi'
  );
});

test('nessun avviso alla chiusura senza modalità avanzata (#230)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.match(
    app,
    /if \(advancedMode && attempts\.length > 0\) \{/,
    'beforeunload deve chiedere sia la modalità avanzata sia una riga nel registro'
  );
  assert.equal(
    /if \(attempts\.length > 0\) \{\s*\n\s*event\.preventDefault\(\)/.test(app),
    false,
    'non deve restare la vecchia condizione, che avvisava sempre'
  );
});

test('la riga per la classe sta sotto la frase del risultato, come pulsante secondario (#230)', async () => {
  const html = await readFile(HTML_URL, 'utf-8');
  const summary = html.indexOf('id="c-summary"');
  const row = html.indexOf('id="c-class-row"');
  const button = html.indexOf('id="c-class-copy"');
  assert.ok(summary > 0 && row > summary, 'il pulsante deve stare sotto la frase del risultato');
  assert.ok(button > row, 'manca il pulsante «Copia il risultato per la classe»');
  const tag = html.slice(html.lastIndexOf('<button', button), html.indexOf('>', button));
  assert.match(tag, /class="btn"/, 'il pulsante è secondario');
  assert.equal(tag.includes('btn primary'), false, 'non deve essere il pulsante primario');
  assert.ok(html.includes('Copia il risultato per la classe'), 'manca la scritta del pulsante');
  assert.ok(
    html.includes('id="c-class-text"') && html.includes('readonly'),
    'serve il campo di sola lettura per quando gli appunti non ci sono'
  );
});

test('il pulsante sparisce a ogni nuova esecuzione e compare col risultato (#230)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  assert.match(
    functionSource(app, 'runModeC'),
    /document\.getElementById\('c-class-row'\)\.hidden = true;/,
    'runModeC deve nascondere il pulsante'
  );
  assert.match(
    functionSource(app, 'renderModeCResult'),
    /document\.getElementById\('c-class-row'\)\.hidden = false;/,
    'renderModeCResult deve mostrarlo'
  );
});

test('la copia usa gli appunti e, se non ci sono, un campo già selezionato (#230)', async () => {
  const app = await readFile(APP_URL, 'utf-8');
  const copy = functionSource(app, 'copyClassRow');
  assert.ok(copy.includes('navigator.clipboard'), 'deve usare navigator.clipboard');
  assert.ok(copy.includes('writeText(text)'), 'deve scrivere la riga negli appunti');
  assert.ok(
    copy.includes('Riga copiata: incollala nel foglio condiviso della classe.'),
    'manca l’avviso dopo la copia'
  );
  assert.ok(copy.includes('field.value = text'), 'nel ripiego la riga va nel campo');
  assert.ok(copy.includes('field.select()'), 'e il campo va selezionato');
  const row = functionSource(app, 'classRowText');
  assert.ok(row.includes('classRow({'), 'la riga deve venire dal modulo puro');
  assert.ok(row.includes('verify') || row.includes('verified === true'), 'deve contare i verificati');
  assert.ok(
    row.includes('complete: isCompleteRun(ranked, C_SAMPLES)'),
    'la completezza la decide il predicato puro, non cAbort: dopo la generazione '
      + 'cAbort torna false anche con pochi testi'
  );
  assert.equal(
    row.includes('complete: !cAbort'),
    false,
    'cAbort da solo sbaglia due casi: stop nel passo 1 e impronte non disponibili'
  );
});

test('il glossario di Inizio non nomina più il registro (#230)', async () => {
  const html = await readFile(HTML_URL, 'utf-8');
  assert.equal(
    /<dt>Registro<\/dt>/.test(html),
    false,
    'la riga «Registro» del glossario è passata alla issue copy: qui basta toglierla'
  );
});
