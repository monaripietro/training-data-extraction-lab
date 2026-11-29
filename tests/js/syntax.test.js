import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site');

function siteScripts() {
  const files = [];
  for (const dir of [siteDir, path.join(siteDir, 'lib')]) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.js')) {
        files.push(path.join(dir, entry.name));
      }
    }
  }
  return files;
}

test('ogni script di site è JavaScript valido come modulo', () => {
  const files = siteScripts();
  assert.ok(files.length > 0, 'nessuno script trovato in site/');
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
      input: readFileSync(file, 'utf-8'),
    });
    assert.equal(
      result.status,
      0,
      `sintassi non valida in ${path.relative(siteDir, file)}: ${result.stderr}`
    );
  }
});
