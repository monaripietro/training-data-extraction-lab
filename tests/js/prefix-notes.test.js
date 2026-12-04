// Note di provenienza e commento per le voci del lab (#204): il file servito
// deve validare e coprire tutte le voci pubblicate, controlli compresi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { noteFor, validateNotes } from '../../site/lib/prefix-notes.js';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');

function readJson(name) {
  return JSON.parse(readFileSync(path.join(SITE, name), 'utf-8'));
}

test('il file delle note valida senza errori', () => {
  const { families, entries, errors } = validateNotes(readJson('prefix-notes.json'));
  assert.deepEqual(errors, []);
  assert.ok(Object.keys(families).length >= 7, 'servono le famiglie dei prefissi');
  assert.ok(Object.keys(entries).length >= 22, 'servono le 16 voci pubbliche e i 6 controlli');
});

test('ogni famiglia ha provenienza e spiegazione non vuote', () => {
  const { families } = validateNotes(readJson('prefix-notes.json'));
  for (const [key, note] of Object.entries(families)) {
    assert.equal(note.family, key, `${key}: la famiglia deve conoscere il proprio nome`);
    assert.ok(note.source.trim().length > 20, `${key}: provenienza troppo corta`);
    assert.ok(note.why.trim().length > 20, `${key}: spiegazione troppo corta`);
  }
});

test('ogni voce pubblicata e ogni controllo ha una famiglia', () => {
  const notes = validateNotes(readJson('prefix-notes.json'));
  const published = [...readJson('prefixes-public.json'), ...readJson('controls.json')];
  assert.ok(published.length > 0, 'nessuna voce da controllare');
  for (const entry of published) {
    const note = noteFor(notes, entry.id);
    assert.ok(note, `la voce ${entry.id} non ha provenienza né commento`);
  }
});

test('una voce senza nota non inventa niente', () => {
  const notes = validateNotes(readJson('prefix-notes.json'));
  assert.equal(noteFor(notes, 'm22'), null);
  assert.equal(noteFor(notes, ''), null);
  assert.equal(noteFor(null, 'm09'), null);
});

test('i controlli usano la famiglia dei testi inventati', () => {
  const notes = validateNotes(readJson('prefix-notes.json'));
  for (const entry of readJson('controls.json')) {
    assert.equal(notes.entries[entry.id], 'control');
  }
});

test('la validazione segnala famiglie e rimandi sbagliati', () => {
  const { errors } = validateNotes({
    families: { bsd: { source: 'Solo la provenienza.' }, mit: 'non un oggetto' },
    entries: { m09: 'bsd', m20: 'gpl', c01: 42 },
  });
  assert.ok(errors.some((error) => error.includes('bsd') && error.includes('why')));
  assert.ok(errors.some((error) => error.includes('mit')));
  assert.ok(errors.some((error) => error.includes('m20') && error.includes('gpl')));
  assert.ok(errors.some((error) => error.includes('c01')));
  assert.deepEqual(validateNotes([]).errors.length, 1);
  assert.deepEqual(validateNotes(null).entries, {});
});
