// Guardie sulla geometria dei box dei passi della modalità C (issue #212):
// i quattro box devono restare identici in tutti i passi, quindi nessuna
// regola `#view-c.is-done ... .c-step*` può cambiare dimensioni, spaziatura o
// nascondere parti del testo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const css = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../site/style.css'),
  'utf-8'
);

const GEOMETRY = [
  'display',
  'visibility',
  'position',
  'flex',
  'flex-direction',
  'flex-wrap',
  'flex-flow',
  'align-items',
  'align-content',
  'align-self',
  'justify-content',
  'order',
  'gap',
  'row-gap',
  'column-gap',
  'grid',
  'grid-template',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'font',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'white-space',
  'overflow',
  'overflow-x',
  'overflow-y',
  'text-overflow',
  'text-indent',
  'transform',
];

const HIDING = ['display', 'visibility', 'height', 'max-height', 'opacity', 'overflow'];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

function eachRule(source) {
  const text = stripComments(source);
  const found = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf('{', index);
    if (open === -1) {
      break;
    }
    let back = open - 1;
    while (back >= 0 && !'}{;'.includes(text[back])) {
      back -= 1;
    }
    const selector = text.slice(back + 1, open).trim().replace(/\s+/g, ' ');
    let depth = 0;
    let end = open;
    for (; end < text.length; end += 1) {
      if (text[end] === '{') {
        depth += 1;
      } else if (text[end] === '}') {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      }
    }
    found.push({ selector, body: text.slice(open + 1, end) });
    index = open + 1;
  }
  return found;
}

function declarations(body) {
  const flat = body.slice(0, body.indexOf('{') === -1 ? body.length : body.indexOf('{'));
  return flat
    .split(';')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.includes(':'))
    .map((chunk) => {
      const colon = chunk.indexOf(':');
      return {
        property: chunk.slice(0, colon).trim().toLowerCase(),
        value: chunk.slice(colon + 1).trim(),
      };
    });
}

const RULES = eachRule(css);

function stepRulesInDoneState() {
  return RULES.filter(
    (rule) => rule.selector.includes('#view-c.is-done') && rule.selector.includes('.c-step')
  );
}

test('nessuna regola is-done tocca la geometria dei box dei passi (#212)', () => {
  const offenders = [];
  for (const rule of stepRulesInDoneState()) {
    for (const declaration of declarations(rule.body)) {
      if (GEOMETRY.includes(declaration.property)) {
        offenders.push(`${rule.selector} { ${declaration.property}: ${declaration.value} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], `regole che cambiano i box al passo 4:\n${offenders.join('\n')}`);
});

test('al passo 4 i box dei passi non nascondono testo o contatori (#212)', () => {
  const offenders = [];
  for (const rule of RULES) {
    if (!rule.selector.includes('#view-c.is-done')) {
      continue;
    }
    if (!/\.c-step-(text|count)/.test(rule.selector)) {
      continue;
    }
    for (const declaration of declarations(rule.body)) {
      if (HIDING.includes(declaration.property)) {
        offenders.push(`${rule.selector} { ${declaration.property}: ${declaration.value} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], `testo dei passi nascosto al passo 4:\n${offenders.join('\n')}`);
});

test('i box dei passi non si compattano in nessuno stato', () => {
  const selectors = stepRulesInDoneState().map((rule) => rule.selector);
  assert.deepEqual(
    selectors,
    [],
    `regole specifiche del passo 4 sui box dei passi: ${selectors.join(', ')}`
  );
});

test('i testi dei passi non vengono troncati con i puntini', () => {
  const offenders = [];
  for (const rule of RULES) {
    if (!rule.selector.includes('.c-step-text')) {
      continue;
    }
    for (const declaration of declarations(rule.body)) {
      if (['white-space', 'text-overflow', 'overflow', 'overflow-x', 'overflow-y'].includes(
        declaration.property
      )) {
        offenders.push(`${rule.selector} { ${declaration.property}: ${declaration.value} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], `testo dei passi troncato:\n${offenders.join('\n')}`);
});

test('i quattro box restano una griglia di quattro colonne', () => {
  const base = RULES.filter((rule) => rule.selector === '.c-steps');
  assert.ok(base.length >= 1, 'manca la regola .c-steps');
  const body = base.map((rule) => rule.body).join('\n');
  assert.match(body, /display:\s*grid/, '.c-steps deve restare una griglia');
  assert.match(
    body,
    /grid-template-columns:\s*repeat\(4,/,
    '.c-steps deve avere quattro colonne in tutti i passi'
  );
});
