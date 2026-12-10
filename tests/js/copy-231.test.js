// Guardie sui testi di D14 (issue #231): la guida parla del «risultato per la
// classe» e non del registro, la pagina del formatore spiega il foglio della
// classe, l'interruttore del piè di pagina si spiega in poche parole.
//
// Sono guardie di testo e di struttura sui file: nessun browser. Le formule del
// foglio le prova Pietro in un foglio Google vero (vedi la issue).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { CLASS_ROW_FIELDS } from '../../site/lib/classRow.js';

const GUIDE_URL = new URL('../../site/guida.html', import.meta.url);
const INDEX_URL = new URL('../../site/index.html', import.meta.url);
const TRAINER_URL = new URL('../../site/formatore.html', import.meta.url);
const APP_URL = new URL('../../site/app.js', import.meta.url);

const COLUMNS = [
  'data',
  'variante',
  'testi',
  'verificati',
  'nei primi 10',
  'completa',
];

// Le sei colonne dell'intestazione del foglio, tabulazioni comprese: devono
// essere le stesse che scrive `classRow` (site/lib/classRow.js).
const HEADER_ROW = COLUMNS.join('\t');

function occurrences(haystack, needle) {
  return haystack.split(needle).length - 1;
}

function words(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function textOf(html) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ');
}

test('la guida ha la sezione «Il risultato per la classe» al posto del registro (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  assert.ok(
    guide.includes('<h3 id="risultato-classe">Il risultato per la classe</h3>'),
    'manca la sezione della guida, con l’ancora #risultato-classe'
  );
  assert.equal(
    guide.includes('<h3>Il registro</h3>'),
    false,
    'la vecchia sezione «Il registro» deve sparire'
  );
  // Il passo 5 della modalità C rimanda alla nuova sezione.
  assert.ok(
    guide.includes('<a href="#risultato-classe">Il risultato per la classe</a>'),
    'il passo del risultato nella C deve rimandare alla nuova sezione'
  );
});

test('le altre menzioni del registro restano solo in modalità avanzata (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  const start = guide.indexOf('id="modalita-avanzata"');
  const advanced = guide.slice(start, guide.indexOf('</section>', start));
  assert.ok(start > 0 && advanced.length > 200, 'manca la sezione della modalità avanzata');
  const outside = occurrences(guide, 'registro') + occurrences(guide, 'Registro');
  const inside = occurrences(advanced, 'registro') + occurrences(advanced, 'Registro');
  assert.equal(
    outside,
    inside,
    'fuori dalla modalità avanzata la guida non deve più parlare di registro'
  );
  assert.ok(inside > 0, 'la modalità avanzata deve spiegare che cosa mostra il registro');
  assert.ok(
    advanced.includes('in fondo\n        alla vista Inizio'),
    'la modalità avanzata si accende dall’interruttore in fondo alla vista Inizio'
  );
});

test('la guida non nomina il formatore e non rimanda alla sua pagina nel corpo (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  assert.equal(
    />[^<]*formatore/i.test(guide),
    false,
    'la parola «formatore» non deve comparire nel testo della guida'
  );
  assert.equal(
    occurrences(guide, 'href="formatore.html'),
    1,
    'alla pagina del formatore si arriva solo dal link nel piè di pagina'
  );
  assert.ok(
    guide.includes('>Pagina per chi conduce il laboratorio<'),
    'il link del piè di pagina si chiama «Pagina per chi conduce il laboratorio»'
  );
});

test('la guida elenca le sei colonne nell’ordine del foglio (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  const start = guide.indexOf('id="risultato-classe"');
  const section = guide.slice(start, guide.indexOf('<h3>Schermi stretti</h3>', start));
  assert.ok(start > 0 && section.length > 500, 'manca la sezione del risultato');
  const list = section.slice(section.indexOf('<ul>'), section.indexOf('</ul>'));
  const items = list.split('<li>').slice(1).map((item) => textOf(item));
  assert.equal(items.length, COLUMNS.length, 'la guida deve elencare sei colonne');
  const keys = ['data', 'variante', 'testi', 'addestramento', 'dieci più sospetti', 'sì'];
  items.forEach((item, index) => {
    assert.ok(
      item.includes(keys[index]),
      `la colonna ${COLUMNS[index]} deve stare al posto ${index + 1}: ${item}`
    );
  });
  assert.ok(
    section.includes('La riga non contiene nessun testo del lab e nessun nome'),
    'la guida deve dire che la riga non contiene testi'
  );
  assert.ok(
    section.includes('Più testi si leggono, più ricordi si trovano'),
    'la guida deve spiegare perché si sommano le righe di tutti'
  );
});

test('l’intestazione del foglio ha le sei colonne che scrive classRow (#231)', async () => {
  const trainer = await readFile(TRAINER_URL, 'utf-8');
  const block = trainer.match(/<pre><code>([^<]+)<\/code><\/pre>/);
  assert.ok(block, 'manca il blocco con l’intestazione da incollare');
  assert.equal(
    block[1],
    HEADER_ROW,
    'l’intestazione deve essere data, variante, testi, verificati, nei primi 10, completa, separate da tabulazioni'
  );
  assert.equal(COLUMNS.length, CLASS_ROW_FIELDS, 'le colonne devono restare quelle di classRow');
});

test('la pagina del formatore spiega il foglio della classe (#231)', async () => {
  const trainer = await readFile(TRAINER_URL, 'utf-8');
  assert.ok(
    trainer.includes('<section class="guida-section" id="foglio">'),
    'manca la sezione «Il foglio della classe»'
  );
  assert.ok(
    trainer.includes('<h2 class="g-title">Il foglio della classe</h2>'),
    'manca il titolo della sezione'
  );
  for (const formula of [
    '=SOMMA.SE(F:F;"sì";C:C)',
    '=SOMMA.SE(F:F;"sì";D:D)',
    '=SOMMA.SE(F:F;"sì";E:E)',
    '=H3/H2',
    '=H4/(10*H5)',
  ]) {
    assert.ok(trainer.includes(formula), `manca la formula ${formula}`);
  }
  assert.ok(
    trainer.includes('=CONTA.SE(F:F;"sì")'),
    'le righe complete servono per la precisione dei primi 10'
  );
  assert.ok(
    /Condividilo <strong>in modifica<\/strong>/.test(trainer),
    'il foglio va condiviso in modifica'
  );
  assert.ok(
    trainer.includes('Non scrivere nomi'),
    'manca l’avvertenza di non scrivere nomi nel foglio'
  );
  assert.ok(
    /H6 = 214\/2\.000 = <strong>10,7%<\/strong>/.test(trainer)
      && /H7 = 96\/\(10 × 20\) = 96\/200 = <strong>48%<\/strong>/.test(trainer),
    'manca l’esempio numerico con le due quote'
  );
  // Revisione di d158710: le etichette non possono stare nella stessa colonna
  // delle formule.
  const labels = [...trainer.matchAll(/<th scope="row">(G\d) — /g)].map((match) => match[1]);
  assert.deepEqual(labels, ['G2', 'G3', 'G4', 'G5', 'G6', 'G7'], 'le etichette stanno in G2…G7');
  assert.ok(
    trainer.includes('etichette in\n        G</strong>') || trainer.includes('etichette in G</strong>'),
    'il testo deve dire dove vanno le etichette'
  );
  for (const where of [
    'in fondo alla vista Inizio',
    'menu «⋯»',
    'Ctrl+Alt+A',
    '?avanzata',
  ]) {
    assert.ok(trainer.includes(where), `manca il modo per arrivare alla modalità avanzata: ${where}`);
  }
});

test('le formule del foglio puntano a celle che contengono una formula (#231)', async () => {
  const trainer = await readFile(TRAINER_URL, 'utf-8');
  const cells = new Map();
  for (const match of trainer.matchAll(/<td data-label="Formula in H">H(\d): <code>=([^<]+)<\/code><\/td>/g)) {
    cells.set(`H${match[1]}`, match[2]);
  }
  assert.deepEqual(
    [...cells.keys()],
    ['H2', 'H3', 'H4', 'H5', 'H6', 'H7'],
    'ogni etichetta deve avere la sua formula, in H2…H7'
  );
  for (const [cell, formula] of cells) {
    for (const reference of formula.match(/H\d/g) ?? []) {
      assert.ok(
        cells.has(reference),
        `la formula in ${cell} usa ${reference}, che non contiene una formula`
      );
    }
  }
});

test('«sì» e «complete» seguono isCompleteRun, non la corsa arrivata in fondo (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  const trainer = await readFile(TRAINER_URL, 'utf-8');
  for (const [name, html] of [['guida', guide], ['formatore', trainer]]) {
    assert.equal(
      /arrivat[ae] in fondo/.test(html),
      false,
      `in ${name} la definizione di «sì» non è più quella di isCompleteRun`
    );
    assert.equal(
      html.includes('Soldi'),
      false,
      `in ${name} non deve restare «Soldi e tempo» senza soldi`
    );
  }
  assert.match(
    guide,
    /<code>sì<\/code> solo se i cento testi sono stati scritti, letti da\s+entrambi i modelli e verificati tutti/,
    'la guida deve dire quando la riga è completa'
  );
  assert.match(
    trainer,
    /quante corse sono complete \(tutti i testi scritti, letti dai due modelli e verificati\)/,
    'la descrizione di G5 deve parlare di corse complete'
  );
});

test('l’interruttore del piè di pagina si spiega in una riga breve (#231)', async () => {
  const html = await readFile(INDEX_URL, 'utf-8');
  const note = html.match(/<p class="hint adv-footer-note">([\s\S]*?)<\/p>/);
  assert.ok(note, 'manca la riga di spiegazione dell’interruttore');
  const text = textOf(note[1]);
  assert.ok(words(text) <= 25, `la spiegazione è troppo lunga: ${words(text)} parole`);
  assert.match(text, /registro dei tentativi/, 'la spiegazione deve nominare il registro dei tentativi');
  assert.match(text, /esportazione CSV/, 'la spiegazione deve nominare l’esportazione');
  assert.match(text, /chi conduce il laboratorio/, 'la spiegazione è rivolta a chi conduce il laboratorio');
});

test('il pulsante e l’avviso della riga per la classe sono brevi (#231)', async () => {
  const html = await readFile(INDEX_URL, 'utf-8');
  const app = await readFile(APP_URL, 'utf-8');
  const label = html.match(/id="c-class-copy">([^<]+)</);
  assert.ok(label, 'manca il pulsante della riga per la classe');
  assert.equal(label[1], 'Copia il risultato per la classe', 'la scritta del pulsante è cambiata');
  assert.ok(words(label[1]) <= 6, `il pulsante supera le sei parole: ${words(label[1])}`);
  const toast = app.match(/showToast\('(Riga copiata[^']*)'\)/);
  assert.ok(toast, 'manca l’avviso dopo la copia');
  assert.equal(
    toast[1],
    'Riga copiata: incollala nel foglio condiviso della classe.',
    'l’avviso è una frase sola: dice che cosa è successo e che cosa fare'
  );
});

test('la guida non promette una copia che il codice non fa (#231)', async () => {
  const guide = await readFile(GUIDE_URL, 'utf-8');
  const app = await readFile(APP_URL, 'utf-8');
  assert.ok(
    guide.includes('Se il browser\n        non dà accesso agli appunti, la riga compare in un campo già\n        selezionato'),
    'la guida deve dire che cosa succede senza appunti'
  );
  assert.ok(
    app.includes('fallback.hidden = false;') && app.includes('field.select();'),
    'il ripiego negli appunti deve esistere davvero'
  );
});
