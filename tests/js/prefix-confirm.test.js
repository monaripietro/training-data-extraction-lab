// Guardia per #207: cambiare prefisso con un risultato visibile deve aprire
// il pop-up di conferma; la conferma nasconde i risultati vecchi.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const HTML_URL = new URL('../../site/index.html', import.meta.url);
const APP_URL = new URL('../../site/app.js', import.meta.url);

test('esiste il modale di conferma con i due pulsanti (#207)', async () => {
  const html = await readFile(HTML_URL, 'utf-8');
  assert.ok(html.includes('id="confirm-box"'), 'manca #confirm-box');
  assert.ok(html.includes('id="confirm-ok"'), 'manca il pulsante «Cambia prefisso»');
  assert.ok(html.includes('id="confirm-cancel"'), 'manca il pulsante «Annulla»');
});

test('choosePrefix mostra il pop-up solo se un risultato è visibile (#207)', async () => {
  const appJs = await readFile(APP_URL, 'utf-8');
  const fn = appJs.match(/function choosePrefix\([\s\S]*?\n\}/);
  assert.ok(fn, 'choosePrefix non trovata');
  assert.ok(fn[0].includes('resultVisible()'), 'choosePrefix deve controllare resultVisible()');
  assert.ok(fn[0].includes('openConfirmPrefix(entry)'), 'choosePrefix deve aprire il pop-up');
  assert.ok(fn[0].includes('applyPrefixSelection(entry)'), 'senza risultato il cambio resta immediato');
});

test('la conferma nasconde i risultati precedenti (#207)', async () => {
  const appJs = await readFile(APP_URL, 'utf-8');
  const fn = appJs.match(/function applyPrefixSelection\([\s\S]*?\n\}/);
  assert.ok(fn, 'applyPrefixSelection non trovata');
  assert.ok(fn[0].includes("'b-result').hidden = true"), 'deve nascondere #b-result');
  assert.ok(fn[0].includes("'b-compare-result').hidden = true"), 'deve nascondere #b-compare-result');
});

test('il pop-up nomina il prefisso scelto', async () => {
  const appJs = await readFile(APP_URL, 'utf-8');
  const fn = appJs.match(/function openConfirmPrefix\([\s\S]*?\n\}/);
  assert.ok(fn, 'openConfirmPrefix non trovata');
  assert.ok(fn[0].includes('visibleId'), 'il titolo deve usare il nome del prefisso cliccato');
  assert.ok(fn[0].includes('confirm-title'), 'deve aggiornare il titolo');
  assert.ok(fn[0].includes('confirm-text'), 'deve aggiornare il testo');
  assert.ok(fn[0].includes('confirm-ok'), 'deve aggiornare il pulsante di conferma');
});
