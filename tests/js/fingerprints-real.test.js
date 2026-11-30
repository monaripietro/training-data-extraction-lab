import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { fingerprint, createLookup, verify } from '../../site/lib/fingerprints.js';

// CA13, dati reali: il file site/fingerprints/memorized-70m.bin è nel
// repository (D12) e contiene solo impronte, mai testi.

const MANIFEST_URL = new URL('../../site/fingerprints/memorized-70m.json', import.meta.url);
const BIN_URL = new URL('../../site/fingerprints/memorized-70m.bin', import.meta.url);
const PUBLIC_URL = new URL('../../site/prefixes-public.json', import.meta.url);
const CONTROLS_URL = new URL('../../site/controls.json', import.meta.url);

async function loadLookup() {
  const manifest = JSON.parse(await readFile(MANIFEST_URL, 'utf-8'));
  const bytes = await readFile(BIN_URL);
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  );
  const hex = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
  return { manifest, bytes, hex, lookup: createLookup(bytes.buffer.slice(0)) };
}

test('il .bin reale ha l\u2019impronta dichiarata nel manifesto', async () => {
  const { manifest, hex } = await loadLookup();
  assert.equal(manifest.format, 1);
  assert.equal(manifest.hash, 'sha256-48');
  assert.equal(manifest.record_bytes, 6);
  assert.equal(manifest.window, 32);
  assert.deepEqual(manifest.starts, [0, 16, 32]);
  assert.equal(hex, manifest.bin_sha256);
});

test('le dimensioni del .bin sono 6 byte per valore del manifesto', async () => {
  const { manifest, bytes } = await loadLookup();
  assert.equal(bytes.length, manifest.count * 6);
});

test('i 16 prefissi pubblici ricostruiti come campioni danno 16/16', async () => {
  const { lookup } = await loadLookup();
  const entries = JSON.parse(await readFile(PUBLIC_URL, 'utf-8'));
  assert.equal(entries.length, 16);
  let verified = 0;
  for (const entry of entries) {
    const sample = [...entry.prefix_ids, ...entry.expected_ids];
    assert.equal(sample.length, 64);
    if (await verify(sample, lookup)) {
      verified += 1;
    }
  }
  assert.equal(verified, 16);
});

test('i 6 controlli inventati danno 0/6', async () => {
  const { lookup } = await loadLookup();
  const entries = JSON.parse(await readFile(CONTROLS_URL, 'utf-8'));
  assert.equal(entries.length, 6);
  let verified = 0;
  for (const entry of entries) {
    const sample = [...entry.prefix_ids, ...entry.expected_ids];
    if (await verify(sample, lookup)) {
      verified += 1;
    }
  }
  assert.equal(verified, 0);
});

test('una finestra di 32 token nota \u00e8 nel file reale', async () => {
  const { manifest, lookup } = await loadLookup();
  const entries = JSON.parse(await readFile(PUBLIC_URL, 'utf-8'));
  const sample = [...entries[0].prefix_ids, ...entries[0].expected_ids];
  const known = await fingerprint(sample.slice(0, 32));
  assert.ok(lookup.count > 100000);
  assert.equal(lookup.has(known), true);
  assert.equal(manifest.revision, 'd97edd12f08884dae3dfcef8d5cbbba5129e49e0');
});
