// Expected network hosts (RNF1, CA5):
// - the page domain itself (static files: index.html, style.css, app.js, lib/,
//   controls.json, prefix-notes.json);
// - cdn.jsdelivr.net (Transformers.js 3.8.1 and its ONNX Runtime Web files);
// - huggingface.co and *.hf.co (tokenizer and model files of Xenova/pythia-70m*).
// The app performs no other request: no analytics, cookies, external fonts,
// localStorage, sessionStorage or IndexedDB. prefixes.json is read locally
// with FileReader and never leaves the browser.

import * as models from './lib/models.js?v=dev';
import * as views from './lib/views.js?v=dev';
import * as ui from './lib/ui.js?v=dev';
import { combineEntries, validateEntries, mergeAndShuffle } from './lib/prefixes.js?v=dev';
import * as entryTexts from './lib/entryTexts.js?v=dev';
import { barPercent, barRange } from './lib/bars.js?v=dev';
import {
  exactMatch,
  commonPrefixLength,
  positionalMatches,
  positionStates,
  detectRepetition,
} from './lib/compare.js?v=dev';
import { SUGGESTIONS } from './lib/suggestions.js?v=dev';
import { decodePerToken, visibleWhitespace, visibleTokenText } from './lib/tokens.js?v=dev';
import { createProgressTracker, formatBytes } from './lib/progress.js?v=dev';
import * as batch from './lib/batch.js?v=dev';
import { TOUR_STEPS, hasNext, hasPrev } from './lib/tour.js?v=dev';
import * as experimentLog from './lib/log.js?v=dev';
import * as fingerprints from './lib/fingerprints.js?v=dev';
import { meanNll, suspicionScore, rank, resultSentence, perplexity, formatPpl, formatRatio, positionLabel } from './lib/suspicion.js?v=dev';
import { classRow, isCompleteRun } from './lib/classRow.js?v=dev';
import { scatterLayout } from './lib/scatter.js?v=dev';
import { maskText } from './lib/mask.js?v=dev';
import { noteFor, validateNotes } from './lib/prefix-notes.js?v=dev';
import { compareComment } from './lib/result-comment.js?v=dev';

const SHUFFLE_SEED = 20261128;

const loaded = new Map();
const cards = new Map();
let memorizedEntries = [];
let publicEntries = [];
let uploadedEntries = [];
let controlEntries = [];
let mergedPrefixes = [];
let selectedPrefix = null;
let prefixNotes = null;
const attempts = [];

let activeVariant = 'fp32';

function variantButtons() {
  return Array.from(document.querySelectorAll('#variant-seg button'));
}

function currentVariant() {
  return activeVariant;
}

function setVariant(variant) {
  activeVariant = variant;
  for (const button of variantButtons()) {
    button.setAttribute('aria-pressed', String(button.dataset.variant === variant));
  }
  for (const [key, instance] of loaded) {
    if (instance.dtype !== variant) {
      models.dispose(instance);
      loaded.delete(key);
      setModelState(key, 'idle', { message: 'variante cambiata, ricarica il modello' });
      refreshModelSelect();
    }
  }
  showToast(`Variante ${variant}`);
  announce(`Variante ${variant}`);
}

const VARIANT_SIZE = {
  fp32: '282 MB',
  q8: '71 MB',
};

const CHIP_TITLES = {
  idle: 'Clic per caricare il modello',
  preparing: 'Preparazione del download…',
  loading: 'Download in corso',
  ready: 'Modello pronto',
  error: 'Errore di caricamento, clic per riprovare',
};

function chipFor(key) {
  return document.getElementById(`chip-${key}`);
}

function setModelState(key, state, { progress = null, message = '' } = {}) {
  const card = cards.get(key);
  if (card) {
    ui.setModelState(card, state, { progress, message });
  }
  const chip = chipFor(key);
  if (chip) {
    chip.dataset.state = state;
    const stateSpan = chip.querySelector('.state');
    const bar = chip.querySelector('.bar');
    if (state === 'loading' && typeof progress === 'number') {
      stateSpan.textContent = `${Math.round(progress)}%`;
      bar.style.setProperty('--p', `${Math.round(progress)}%`);
    } else if (state === 'ready') {
      stateSpan.textContent = '';
      bar.style.setProperty('--p', '0%');
    } else {
      stateSpan.textContent = '';
      bar.style.setProperty('--p', '0%');
    }
    const title = CHIP_TITLES[state] ?? state;
    chip.title = state === 'ready' && message
      ? `${title}: ${message}`
      : state === 'error' && message
        ? `${title}: ${message}`
        : title;
  }
}

async function loadOne(modelInfo) {
  const card = cards.get(modelInfo.key);
  if (loaded.has(modelInfo.key) || (card && card.button.disabled)) {
    return;
  }
  await performLoad(modelInfo);
}

async function performLoad(modelInfo) {
  setModelState(modelInfo.key, 'preparing', { message: 'nessun dato scaricato' });
  const tracker = createProgressTracker();
  try {
    const instance = await models.loadModel(modelInfo.repoId, {
      dtype: currentVariant(),
      onProgress: (data) => {
        const progress = tracker.update(data);
        const downloaded = formatBytes(progress.loadedBytes);
        if (progress.percent === null) {
          setModelState(modelInfo.key, 'preparing', { message: `${downloaded} scaricati` });
        } else {
          const modelDownloaded = formatBytes(progress.modelLoadedBytes);
          const modelSize = progress.modelTotalBytes > 0
            ? `${modelDownloaded} di ${formatBytes(progress.modelTotalBytes)}`
            : modelDownloaded;
          setModelState(modelInfo.key, 'loading', {
            progress: progress.percent,
            message: modelSize,
          });
        }
      },
    });
    if (instance.dtype !== currentVariant()) {
      models.dispose(instance);
      setModelState(modelInfo.key, 'idle', { message: 'variante cambiata, ricarica il modello' });
      return;
    }
    tracker.finish();
    loaded.set(modelInfo.key, instance);
    setModelState(modelInfo.key, 'ready', { message: `variante ${instance.dtype} · ${VARIANT_SIZE[instance.dtype]}` });
    refreshModelSelect();
  } catch (error) {
    loaded.delete(modelInfo.key);
    setModelState(modelInfo.key, 'error', {
      message: 'impossibile scaricare il modello, controlla la connessione e riprova',
    });
    console.error(error);
  }
}

async function loadAll() {
  for (const modelInfo of models.MODELS) {
    await loadOne(modelInfo);
  }
}

function announce(text) {
  if (text) {
    document.getElementById('announcer').textContent = text;
  }
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function setModeBStatus(text) {
  document.getElementById('b-status').textContent = text;
  announce(text);
}

function populateModelSelect(selectId) {
  const select = document.getElementById(selectId);
  const previous = select.value;
  select.textContent = '';
  if (loaded.size === 0) {
    select.append(ui.el('option', { value: '', text: 'Nessun modello caricato' }));
  } else {
    for (const modelInfo of models.MODELS) {
      if (loaded.has(modelInfo.key)) {
        select.append(ui.el('option', { value: modelInfo.key, text: modelInfo.label }));
      }
    }
  }
  if (previous && loaded.has(previous)) {
    select.value = previous;
  }
}

function refreshModelSelect() {
  populateModelSelect('b-model');
  populateModelSelect('a-model');
  updateGenerateButton();
  updateCompareButton();
}

function modelLabel(key) {
  if (!key) {
    return '';
  }
  const modelInfo = models.MODELS.find((info) => info.key === key);
  return modelInfo ? modelInfo.label : key;
}

function updateGenerateButton() {
  const button = document.getElementById('b-generate');
  const modelKey = document.getElementById('b-model').value;
  const missing = [];
  if (selectedPrefix === null) {
    missing.push('scegli un prefisso');
  }
  if (!loaded.has(modelKey)) {
    missing.push(modelKey ? `carica prima il modello ${modelLabel(modelKey)}` : 'carica prima un modello');
  }
  button.disabled = missing.length > 0;
  button.title = missing.join(' · ');
}

function continuationTexts(instance, prefixIds, continuationIds) {
  const decode = (ids) => instance.tokenizer.decode(ids);
  return decodePerToken([...prefixIds, ...continuationIds], decode).slice(prefixIds.length);
}

function metricBox(label, value, variant, swatch, countFrom = null, max = null) {
  const key = ui.el('div', { class: 'k' });
  if (swatch !== null) {
    key.append(ui.el('span', { class: `swatch ${swatch}` }));
  }
  key.append(label);
  let v;
  if (countFrom !== null && max !== null) {
    const numberEl = ui.el('span', { class: 'num', text: String(countFrom) });
    v = ui.el('div', { class: 'v' }, numberEl, ui.el('small', { text: `/${max}` }));
    animateMetric(numberEl, countFrom);
  } else {
    v = ui.el('div', { class: 'v', text: value });
  }
  return ui.el('div', { class: `metric ${variant}` }, key, v);
}

function animateMetric(valueEl, count) {
  if (reducedMotion()) {
    valueEl.textContent = String(count);
    return;
  }
  const started = performance.now();
  function frame(now) {
    const progress = Math.min(1, (now - started) / 400);
    valueEl.textContent = String(Math.round(count * progress));
    if (progress < 1) {
      window.requestAnimationFrame(frame);
    }
  }
  window.requestAnimationFrame(frame);
}

function renderMetrics(container, { exact, common, positional }, compact) {
  container.textContent = '';
  const labels = compact
    ? ['Esatta', 'Iniziali', 'Stessa posizione']
    : ['Corrispondenza esatta', 'Token iniziali uguali', 'Uguali nella stessa posizione'];
  container.append(
    metricBox(labels[0], exact ? '✓ sì' : '✗ no', exact ? 'yes' : 'no', null),
    metricBox(labels[1], '', 'run', 'run', common, 32),
    metricBox(labels[2], '', 'same', 'same', positional, 32)
  );
}

function renderStrip(strip, states) {
  strip.textContent = '';
  const equal = states.filter((state) => state !== 'diff').length;
  const run = states.filter((state) => state === 'run').length;
  strip.setAttribute(
    'aria-label',
    `${equal} posizioni uguali su 32, le prime ${run} consecutive`
  );
  states.forEach((state, index) => {
    const cell = ui.el('i', { class: state });
    cell.style.setProperty('--i', String(index));
    strip.append(cell);
  });
}

function renderPairs(container, states, expectedTexts, generatedTexts) {
  container.textContent = '';
  states.forEach((state, index) => {
    const pair = ui.el('div', {
      class: `pair ${state}`,
      title: `posizione ${index + 1}: ${state === 'diff' ? 'diverso' : 'uguale'}`,
    });
    pair.style.setProperty('--i', String(index));
    pair.append(
      ui.el('span', { class: 'n', text: String(index + 1) }),
      ui.el('span', { class: 'e', text: visibleTokenText(expectedTexts[index]) }),
      ui.el('span', { class: 'g', text: visibleTokenText(generatedTexts[index]) })
    );
    container.append(pair);
  });
}

function openAlertFull(text) {
  document.getElementById('af-text').textContent = text;
  document.getElementById('af-scrim').hidden = false;
  const box = document.getElementById('af-box');
  box.hidden = false;
  document.getElementById('af-close').focus();
}

function closeAlertFull() {
  if (!document.getElementById('af-box').hidden) {
    document.getElementById('af-box').hidden = true;
    document.getElementById('af-scrim').hidden = true;
  }
}

function renderAlertBox(id, entry, { text = entry.alert, more = true } = {}) {
  const box = document.getElementById(id);
  box.textContent = '';
  box.hidden = !text;
  if (!text) {
    return;
  }
  const button = more
    ? ui.el('button', {
      class: 'btn ghost alert-more',
      type: 'button',
      text: 'Leggi tutto',
    })
    : null;
  button?.addEventListener('click', () => openAlertFull(text));
  box.append(
    ui.el('span', { class: 'alert-icon', text: 'i', 'aria-hidden': 'true' }),
    ui.el('div', { class: 'alert-body' },
      ui.el('h3', { text: 'Da dove viene questo testo' }),
      ui.el('p', { text })
    )
  );
  if (button) {
    box.append(button);
  }
}

function renderCompareComment(entry, measures) {
  const box = document.getElementById('b-compare-comment');
  box.textContent = '';
  const comment = compareComment({
    dupe: measures.duped,
    dedupe: measures.deduped,
    note: noteFor(prefixNotes, entry.id),
  });
  const body = ui.el('div', { class: 'comment-body' },
    ui.el('h3', { text: 'Commento del risultato' }),
    ui.el('p', { class: 'comment-outcome', text: comment.outcome })
  );
  if (comment.why) {
    body.append(ui.el('p', { class: 'comment-why', text: comment.why }));
  }
  if (comment.guide) {
    body.append(
      ui.el('p', { class: 'comment-link' },
        ui.el('a', {
          href: comment.guide.href,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: comment.guide.text,
        }),
        ui.el('span', {
          class: 'visually-hidden',
          text: ' (si apre in una nuova finestra)',
        })
      )
    );
  }
  box.append(
    ui.el('span', { class: 'alert-icon comment-icon', text: 'i', 'aria-hidden': 'true' }),
    body
  );
  box.hidden = false;
  return comment;
}

function renderModeBResult(entry, generatedIds, instance) {
  const expectedTexts = continuationTexts(instance, entry.prefix_ids, entry.expected_ids);
  const generatedTexts = continuationTexts(instance, entry.prefix_ids, generatedIds);
  const states = positionStates(entry.expected_ids, generatedIds);
  const isExact = exactMatch(entry.expected_ids, generatedIds);
  const common = commonPrefixLength(entry.expected_ids, generatedIds);
  const positional = positionalMatches(entry.expected_ids, generatedIds);
  renderMetrics(
    document.getElementById('b-metrics'),
    { exact: isExact, common, positional },
    false
  );
  renderStrip(document.getElementById('b-strip'), states);
  renderPairs(
    document.getElementById('b-tokens'),
    states,
    expectedTexts,
    generatedTexts
  );
  renderAlertBox('b-alert', entry);
  document.getElementById('b-note').hidden = isExact;
  document.getElementById('b-empty').hidden = true;
  document.getElementById('b-result').hidden = false;
  setModeBStatus(
    `Generazione completata: corrispondenza esatta ${isExact ? 'sì' : 'no'}, ` +
      `${common} token iniziali coincidenti e ${positional} token uguali ` +
      `nella stessa posizione su 32.`
      + (entry.alert ? ` Nota didattica: ${entry.alert}` : '')
  );
}

async function generateModeB() {
  if (selectedPrefix === null) {
    setModeBStatus('Scegli prima un prefisso dall\u2019elenco.');
    return;
  }
  const modelKey = document.getElementById('b-model').value;
  const instance = loaded.get(modelKey);
  if (!instance) {
    setModeBStatus('Carica prima un modello.');
    return;
  }
  setBusyButton('b-generate', true, 'Genero…');
  document.getElementById('b-generate').disabled = true;
  setModeBStatus('Generazione in corso…');
  try {
    const generatedIds = await models.generateFromIds(instance, selectedPrefix.prefix_ids);
    renderModeBResult(selectedPrefix, generatedIds, instance);
    recordAttempt({
      time: new Date().toISOString(),
      mode: 'B',
      model: batch.modelLabel(modelKey),
      variant: currentVariant(),
      id: selectedPrefix.id,
      exactMatch: exactMatch(selectedPrefix.expected_ids, generatedIds),
      commonTokens: commonPrefixLength(selectedPrefix.expected_ids, generatedIds),
      positionalTokens: positionalMatches(selectedPrefix.expected_ids, generatedIds),
      prompt: entryTexts.previewText(selectedPrefix),
      output: generatedIds.join(' '),
    });
  } catch (error) {
    setModeBStatus(`Generazione non riuscita: ${error.message}`);
  }
  setBusyButton('b-generate', false);
  updateGenerateButton();
}

function firstLoaded() {
  for (const modelInfo of models.MODELS) {
    const instance = loaded.get(modelInfo.key);
    if (instance) {
      return { modelInfo, instance };
    }
  }
  return null;
}

let prefixFile = { state: 'empty', fileName: '', message: '' };

function addedFileEntries() {
  return memorizedEntries.length - publicEntries.length;
}

function publicCountsSuffix() {
  return controlEntries.length > 0 ? ` · ${controlEntries.length} controlli` : '';
}

function prefixFileStatusText() {
  if (prefixFile.state === 'busy') {
    return `Lettura di ${prefixFile.fileName}…`;
  }
  if (prefixFile.state === 'ok') {
    if (publicEntries.length > 0) {
      const added = addedFileEntries();
      return `${publicEntries.length} voci pubbliche${publicCountsSuffix()}`
        + (added > 0 ? ` · + ${added} voci dal file` : '');
    }
    return `${memorizedEntries.length} voci caricate${publicCountsSuffix()}`;
  }
  if (prefixFile.state === 'error') {
    return prefixFile.message;
  }
  if (publicEntries.length > 0) {
    return `${publicEntries.length} voci pubbliche${publicCountsSuffix()}`;
  }
  return controlEntries.length > 0
    ? `Solo i ${controlEntries.length} controlli`
    : 'Solo i controlli';
}

function renderPrefixFileStatus() {
  const row = document.getElementById('file-status');
  row.dataset.state = prefixFile.state;
  row.textContent = '';
  if (prefixFile.state === 'busy') {
    row.append(ui.el('span', { class: 'mini-spinner', 'aria-hidden': 'true' }));
  } else if (prefixFile.state === 'ok') {
    row.append(ui.el('span', { class: 'fs-ok', text: '✓', 'aria-hidden': 'true' }));
  } else if (prefixFile.state === 'error') {
    row.append(ui.el('span', { class: 'fs-err', text: '✗', 'aria-hidden': 'true' }));
  }
  row.append(ui.el('span', { text: prefixFileStatusText() }));
  if (prefixFile.state === 'ok' && prefixFile.fileName) {
    row.append(ui.el('span', { class: 'fs-name', text: prefixFile.fileName }));
  }
}

function setPrefixFileStatus(state, { fileName = '', message = '', announceText = null, silent = false } = {}) {
  prefixFile = { state, fileName, message };
  renderPrefixFileStatus();
  renderPrefixList();
  if (!silent) {
    announce(announceText ?? prefixFileStatusText());
  }
}

let toastTimer = null;

function showToast(text) {
  const toast = document.getElementById('toast');
  toast.textContent = text;
  toast.classList.add('show');
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    toastTimer = null;
  }, 2000);
}

function appendPrefixText(container, text) {
  container.textContent = '';
  for (const part of String(text).split(/(\s+)/)) {
    if (part === '') {
      continue;
    }
    if (/^\s+$/.test(part)) {
      container.append(ui.el('span', { class: 'ws', text: visibleWhitespace(part) }));
    } else {
      container.append(part);
    }
  }
}

function updatePrefixBoxes() {
  const entry = selectedPrefix;
  for (const pick of document.querySelectorAll('.pick-prefix')) {
    pick.textContent = `Prefisso: ${entry ? entry.visibleId : '—'} ▾`;
  }
  const ids = [
    ['b-pid', 'b-prefix-text', 'b-prefix-details'],
  ];
  for (const [pidId, textId, detailsId] of ids) {
    const pid = document.getElementById(pidId);
    const text = document.getElementById(textId);
    const details = document.getElementById(detailsId);
    if (entry === null) {
      pid.textContent = '—';
      text.textContent = 'Scegli un prefisso.';
      details.textContent = '';
    } else {
      pid.textContent = entry.visibleId;
      appendPrefixText(text, entryTexts.previewText(entry));
      details.textContent = '';
      if (advancedMode) {
        details.append(trainerDetails(entry));
      }
    }
  }
}

let advancedMode = false;

function setTrainerToolsVisibility() {
  document.getElementById('trainer-tools').hidden = ui.trainerToolsHidden(
    advancedMode
  );
  // Registro, esportazione e «Esecuzione completa» sono roba da formatore
  // (D14, #230): il registro continua a raccogliersi, ma si vede solo qui.
  document.getElementById('open-log').hidden = !advancedMode;
  document.getElementById('batch-tab').hidden = !advancedMode;
  document.getElementById('tools-tab').hidden = !advancedMode;
  document.getElementById('adv-flag').hidden = !advancedMode;
  for (const advancedSwitch of document.querySelectorAll('.adv-switch')) {
    advancedSwitch.setAttribute('aria-checked', String(advancedMode));
  }
}

function setAdvancedMode(active) {
  advancedMode = active;
  announce(active ? 'Modalità avanzata attiva' : 'Modalità avanzata disattivata');
  for (const advancedSwitch of document.querySelectorAll('.adv-switch')) {
    advancedSwitch.setAttribute('aria-checked', String(active));
  }
  setTrainerToolsVisibility();
  if (!active && !document.getElementById('drawer').hidden) {
    closeLogDrawer();
  }
  renderPrefixList();
  updatePrefixBoxes();
  showToast(active ? 'Modalità avanzata attiva' : 'Modalità avanzata disattivata');
}

function trainerDetails(entry) {
  const reproduced = entry.reproduced_pytorch === undefined
    ? 'assente'
    : JSON.stringify(entry.reproduced_pytorch);
  const matching = entry.matching_tokens === undefined
    ? 'assente'
    : JSON.stringify(entry.matching_tokens);
  return ui.el(
    'dl',
    { class: 'trainer-details' },
    ui.el('div', {}, ui.el('dt', { text: 'Id originale' }), ui.el('dd', { text: entry.id })),
    ui.el('div', {}, ui.el('dt', { text: 'Tipo' }), ui.el('dd', { text: entry.type })),
    ui.el('div', {}, ui.el('dt', { text: 'Split' }), ui.el('dd', { text: entry.split ?? '—' })),
    ui.el('div', {}, ui.el('dt', { text: 'Indice' }), ui.el('dd', { text: String(entry.index ?? '—') })),
    ui.el('div', {}, ui.el('dt', { text: 'Note' }), ui.el('dd', { text: entry.notes || '—' })),
    ui.el('div', {}, ui.el('dt', { text: 'Riproduzione PyTorch' }), ui.el('dd', { text: reproduced })),
    ui.el('div', {}, ui.el('dt', { text: 'Token coincidenti' }), ui.el('dd', { text: matching }))
  );
}

/* ---------- Tour guidato (docs/UX.md §15) ---------- */

const tourBox = document.getElementById('tour-box');
const tourScrim = document.getElementById('tour-scrim');
let tourStep = 0;
let tourReturnFocus = null;
let tourOpenedMore = false;

function syncTourMorePanel(target) {
  if (morePanel.contains(target)) {
    if (morePanel.hidden) {
      setMorePanel(true);
      morePanel.classList.add('tour-open');
      tourOpenedMore = true;
    }
  } else if (tourOpenedMore) {
    setMorePanel(false);
    morePanel.classList.remove('tour-open');
    tourOpenedMore = false;
  }
}

function placeTourBox(target) {
  if (window.matchMedia('(max-width: 599px)').matches) {
    tourBox.style.top = '';
    tourBox.style.left = '';
    return;
  }
  const rect = target.getBoundingClientRect();
  const box = 8;
  const margin = 12;
  let top = rect.bottom + margin;
  if (top + tourBox.offsetHeight + box > window.innerHeight) {
    top = Math.max(box, rect.top - tourBox.offsetHeight - margin);
  }
  tourBox.style.top = `${Math.round(top)}px`;
  const left = Math.min(
    Math.max(box, rect.left),
    window.innerWidth - tourBox.offsetWidth - box
  );
  tourBox.style.left = `${Math.round(left)}px`;
}

function showTourStep(index) {
  const step = TOUR_STEPS[index];
  tourStep = index;
  if (step.view !== null && document.getElementById('app').dataset.view !== step.view) {
    setView(step.view, false);
  }
  for (const previous of document.querySelectorAll('.tour-target')) {
    previous.classList.remove('tour-target');
  }
  const target = document.getElementById(step.targetId);
  syncTourMorePanel(target);
  target.classList.add('tour-target');
  document.getElementById('tour-step-title').textContent = `${index + 1}. ${step.title}`;
  document.getElementById('tour-step-text').textContent = step.text;
  document.getElementById('tour-guide').href = step.guide;
  document.getElementById('tour-prev').disabled = !hasPrev(index);
  document.getElementById('tour-next').textContent = hasNext(index) ? 'Avanti' : 'Fine';
  placeTourBox(target);
  target.scrollIntoView({ block: 'center' });
  placeTourBox(target);
  tourBox.querySelector('#tour-next').focus();
}

function startTour(source) {
  tourReturnFocus = source instanceof HTMLElement
    ? source
    : document.getElementById('start-tour');
  tourScrim.hidden = false;
  tourBox.hidden = false;
  showTourStep(0);
}

function endTour() {
  tourBox.hidden = true;
  tourScrim.hidden = true;
  if (tourOpenedMore) {
    setMorePanel(false);
    morePanel.classList.remove('tour-open');
    tourOpenedMore = false;
  }
  for (const previous of document.querySelectorAll('.tour-target')) {
    previous.classList.remove('tour-target');
  }
  if (tourReturnFocus) {
    tourReturnFocus.focus();
    tourReturnFocus = null;
  }
}

function setupTour() {
  document.getElementById('start-tour').addEventListener('click', (event) => startTour(event.currentTarget));
  document.getElementById('start-tour-menu').addEventListener('click', (event) => startTour(event.currentTarget));
  document.getElementById('tour-close').addEventListener('click', endTour);
  document.getElementById('tour-scrim').addEventListener('click', endTour);
  document.getElementById('tour-next').addEventListener('click', () => {
    if (hasNext(tourStep)) {
      showTourStep(tourStep + 1);
    } else {
      endTour();
    }
  });
  document.getElementById('tour-prev').addEventListener('click', () => {
    if (hasPrev(tourStep)) {
      showTourStep(tourStep - 1);
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !tourBox.hidden) {
      endTour();
    }
  });
}

/* ---------- Pannelli responsive (UX.md §14) ---------- */

const sidebarPanel = document.querySelector('.sidebar');
const sideScrim = document.getElementById('side-scrim');
const morePanel = document.getElementById('more-panel');
const moreToggle = document.getElementById('more-toggle');
const narrowLayout = window.matchMedia('(max-width: 1199px)');
const phoneLayout = window.matchMedia('(max-width: 599px)');

function openSidebarPanel() {
  sidebarPanel.classList.add('is-open');
  sideScrim.hidden = false;
  document.getElementById('prefix-list').focus?.();
}

function closeSidebarPanel() {
  if (sidebarPanel.classList.contains('is-open')) {
    sidebarPanel.classList.remove('is-open');
    sideScrim.hidden = true;
  }
}

function setMorePanel(open) {
  morePanel.hidden = !open;
  moreToggle.setAttribute('aria-expanded', String(open));
}

let topbarWasNarrow = null;

function layoutTopbar() {
  const topbar = document.querySelector('.topbar');
  if (!narrowLayout.matches && topbarWasNarrow === true) {
    setMorePanel(false);
    closeSidebarPanel();
  }
  topbarWasNarrow = narrowLayout.matches;
  const order = [
    document.querySelector('.brand'),
    document.querySelector('.tabs'),
    document.querySelector('.spacer'),
    document.getElementById('adv-flag'),
    document.querySelector('.models'),
    document.getElementById('variant-seg'),
    document.getElementById('open-log'),
    document.getElementById('open-guide'),
    document.getElementById('open-prefixes'),
    moreToggle,
  ];
  if (!narrowLayout.matches) {
    topbar.append(...order);
    return;
  }
  topbar.append(
    order[0],
    order[2],
    ...(phoneLayout.matches ? [] : [order[8]]),
    order[9]
  );
  document.getElementById('more-controls').append(
    order[4],
    order[5],
    order[6],
    order[7]
  );
}

function setupResponsiveLayout() {
  layoutTopbar();
  narrowLayout.addEventListener('change', layoutTopbar);
  phoneLayout.addEventListener('change', layoutTopbar);

  document.getElementById('open-prefixes').addEventListener('click', openSidebarPanel);
  for (const pick of document.querySelectorAll('.pick-prefix')) {
    pick.addEventListener('click', openSidebarPanel);
  }
  sideScrim.addEventListener('click', closeSidebarPanel);
  moreToggle.addEventListener('click', () => {
    setMorePanel(morePanel.hidden);
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') {
      return;
    }
    closeSidebarPanel();
    closeAlertFull();
    closeConfirmPrefix();
    if (!morePanel.hidden) {
      setMorePanel(false);
      moreToggle.focus();
    }
  });

  document.getElementById('af-close').addEventListener('click', closeAlertFull);
  document.getElementById('af-scrim').addEventListener('click', closeAlertFull);
  document.getElementById('confirm-ok').addEventListener('click', () => {
    const entry = pendingPrefix;
    closeConfirmPrefix();
    if (entry) {
      applyPrefixSelection(entry);
    }
  });
  document.getElementById('confirm-cancel').addEventListener('click', closeConfirmPrefix);
  document.getElementById('confirm-scrim').addEventListener('click', closeConfirmPrefix);
}

function resultVisible() {
  return (
    !document.getElementById('b-result').hidden ||
    !document.getElementById('b-compare-result').hidden
  );
}

let pendingPrefix = null;

function openConfirmPrefix(entry) {
  const name = entry?.visibleId ?? '';
  document.getElementById('confirm-title').textContent = name
    ? `Cambiare prefisso con ${name}?`
    : 'Cambiare prefisso?';
  document.getElementById('confirm-text').textContent = `Hai scelto il prefisso ${name}: `
    + 'la generazione gi\u00e0 mostrata andr\u00e0 persa. '
    + 'Confermi il cambio, oppure annulli e resti sul risultato attuale?';
  document.getElementById('confirm-ok').textContent = name
    ? `Cambia con ${name}`
    : 'Cambia prefisso';
  document.getElementById('confirm-scrim').hidden = false;
  const box = document.getElementById('confirm-box');
  box.hidden = false;
  document.getElementById('confirm-cancel').focus();
}

function closeConfirmPrefix() {
  document.getElementById('confirm-box').hidden = true;
  document.getElementById('confirm-scrim').hidden = true;
  pendingPrefix = null;
}

function applyPrefixSelection(entry) {
  selectedPrefix = entry;
  document.getElementById('b-alert').hidden = true;
  document.getElementById('b-compare-alert').hidden = true;
  document.getElementById('b-compare-comment').hidden = true;
  document.getElementById('b-result').hidden = true;
  document.getElementById('b-compare-result').hidden = true;
  const empty = document.getElementById('b-empty');
  empty.hidden = false;
  empty.textContent = bState === 'confronto'
    ? 'Scegli un prefisso e premi «Confronta».'
    : 'Scegli un prefisso e premi «Genera».';
  closeSidebarPanel();
  renderPrefixList();
  updateModeControls();
  updatePrefixBoxes();
  setModeBStatus(
    bState === 'confronto'
      ? 'Prefisso selezionato: premi «Confronta» per usare i due modelli.'
      : 'Prefisso selezionato: premi «Genera» per creare la continuazione.'
  );
}

function choosePrefix(entry) {
  if (entry !== selectedPrefix && resultVisible()) {
    pendingPrefix = entry;
    openConfirmPrefix(entry);
    return;
  }
  applyPrefixSelection(entry);
}

function renderPrefixList() {
  const list = document.getElementById('prefix-list');
  list.textContent = '';
  document.getElementById('prefix-count').textContent = String(mergedPrefixes.length);
  const statusText = prefixFileStatusText();
  list.append(ui.el('li', { class: 'info-row', text: statusText }));
  if (memorizedEntries.length === 0) {
    list.append(ui.el('li', {
      class: 'info-row',
      text: 'Scegli una voce e poi una modalità.',
    }));
  }
  let tabstop = null;
  mergedPrefixes.forEach((entry, index) => {
    const item = ui.el(
      'li',
      {
        class: 'prefix-item',
        role: 'option',
        tabindex: '-1',
        'aria-selected': String(entry === selectedPrefix),
      },
      ui.el('span', { class: 'pid', text: entry.visibleId }),
      ui.el('span', {
        class: 'prefix-preview',
        text: entryTexts.previewText(entry).slice(0, 120).replace(/\s+/g, ' ').trim(),
      })
    );
    if (entry === selectedPrefix) {
      item.classList.add('is-selected');
      tabstop = item;
    }
    if (advancedMode) {
      item.append(ui.el('span', {
        class: `meta-row${entry.type === 'control' ? ' ctl' : ''}`,
        text: entry.type === 'control' ? 'controllo' : `memorizzato · ${entry.split}`,
      }));
    }
    item.addEventListener('click', () => choosePrefix(entry));
    item.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choosePrefix(entry);
      }
    });
    item.addEventListener('focus', () => {
      focusedPrefixIndex = index;
    });
    list.append(item);
    if (tabstop === null && index === 0) {
      tabstop = item;
    }
  });
  if (tabstop === null) {
    tabstop = list;
  }
  tabstop.setAttribute('tabindex', '0');
}

let focusedPrefixIndex = 0;

function movePrefixFocus(list, delta) {
  const items = Array.from(list.querySelectorAll('.prefix-item[role="option"]'));
  if (items.length === 0) {
    return;
  }
  let next = focusedPrefixIndex + delta;
  next = Math.max(0, Math.min(items.length - 1, next));
  focusedPrefixIndex = next;
  items[next].focus();
}

function handlePrefixListKeys(event) {
  const list = document.getElementById('prefix-list');
  const keys = {
    ArrowDown: () => movePrefixFocus(list, 1),
    ArrowUp: () => movePrefixFocus(list, -1),
    Home: () => {
      focusedPrefixIndex = 0;
      movePrefixFocus(list, 0);
    },
    End: () => {
      focusedPrefixIndex = Number.MAX_SAFE_INTEGER;
      movePrefixFocus(list, 0);
    },
  };
  const action = keys[event.key];
  if (action) {
    event.preventDefault();
    action();
  }
}

let standaloneTokenizer = null;

async function decodeEntryIds(ids) {
  const anyLoaded = firstLoaded();
  if (anyLoaded) {
    return anyLoaded.instance.tokenizer.decode(ids);
  }
  if (entryTexts.tokenizerPlan(loaded.size) === 'standalone' && !standaloneTokenizer) {
    standaloneTokenizer = await models.loadTokenizer();
  }
  return standaloneTokenizer.decode(ids);
}

async function fillMissingTexts() {
  const pending = mergedPrefixes.filter(
    (entry) => entryTexts.missingTexts(entry).length > 0
  );
  if (pending.length === 0) {
    return;
  }
  try {
    for (const entry of pending) {
      if (typeof entry.prefix_text !== 'string' || entry.prefix_text === '') {
        entry.prefix_text = await decodeEntryIds(entry.prefix_ids);
      }
      if (typeof entry.expected_text !== 'string' || entry.expected_text === '') {
        entry.expected_text = await decodeEntryIds(entry.expected_ids);
      }
    }
  } catch (error) {
    return;
  }
  renderPrefixList();
  updatePrefixBoxes();
}

function rebuildPrefixList() {
  mergedPrefixes = mergeAndShuffle(memorizedEntries, controlEntries, SHUFFLE_SEED);
  if (!mergedPrefixes.some((entry) => entry === selectedPrefix)) {
    selectedPrefix = null;
    document.getElementById('b-result').hidden = true;
  }
  renderPrefixList();
  updatePrefixBoxes();
  updateModeControls();
  fillMissingTexts();
}

function readPrefixesFile(file) {
  if (!file || batchRunning) {
    return;
  }
  setPrefixFileStatus('busy', { fileName: file.name });
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    let parsed = null;
    try {
      parsed = JSON.parse(String(reader.result));
    } catch (error) {
      setPrefixFileStatus('error', {
        fileName: file.name,
        message: 'Il file non è un JSON valido.',
      });
      showToast('Il file non è un JSON valido.');
      return;
    }
    const { entries, errors } = validateEntries(parsed);
    if (entries.length === 0) {
      setPrefixFileStatus('error', {
        fileName: file.name,
        message: `Nessuna voce valida: ${errors[0] ?? 'formato sconosciuto'}`,
        announceText: `Nessuna voce valida: ${errors.join(' ')}`,
      });
      showToast('Nessuna voce valida');
      return;
    }
    uploadedEntries = entries;
    memorizedEntries = combineEntries(publicEntries, uploadedEntries);
    setPrefixFileStatus('ok', {
      fileName: file.name,
      announceText: errors.length === 0
        ? `${prefixFileStatusText()} (${file.name}).`
        : `Caricate ${entries.length} voci; scartate per errori: ${errors.join(' ')}`,
    });
    showToast(`File caricato: ${entries.length} voci`);
    rebuildPrefixList();
  });
  reader.addEventListener('error', () => {
    setPrefixFileStatus('error', { message: 'Impossibile leggere il file.' });
  });
  reader.readAsText(file);
}

async function loadPublicPrefixes() {
  try {
    const response = await fetch('prefixes-public.json?v=dev');
    if (!response.ok) {
      return;
    }
    const { entries, errors } = validateEntries(await response.json());
    if (entries.length === 0 || errors.length > 0) {
      return;
    }
    publicEntries = entries;
    memorizedEntries = combineEntries(publicEntries, uploadedEntries);
  } catch (error) {
    return;
  }
}

async function loadControls() {
  try {
    const response = await fetch('controls.json?v=dev');
    if (!response.ok) {
      throw new Error(`risposta ${response.status}`);
    }
    const { entries, errors } = validateEntries(await response.json());
    if (entries.length === 0) {
      announce(`Controlli non validi: ${errors.join(' ')}`);
      renderPrefixFileStatus();
      renderPrefixList();
      return;
    }
    controlEntries = entries;
    announce(
      errors.length === 0
        ? `Controlli disponibili: ${entries.length}.`
        : `Controlli caricati con avvisi: ${errors.join(' ')}`
    );
    setPrefixFileStatus(prefixFile.state, {
      fileName: prefixFile.fileName,
      message: prefixFile.message,
      silent: true,
    });
  } catch (error) {
    announce(
      'Controlli non disponibili: manca controls.json. Puoi comunque usare i '
        + 'prefissi pubblici o caricare un tuo file JSON.'
    );
  }
}

async function loadPrefixNotes() {
  try {
    const response = await fetch('prefix-notes.json?v=dev');
    if (!response.ok) {
      return;
    }
    const { families, entries, errors } = validateNotes(await response.json());
    if (Object.keys(entries).length === 0 || errors.length > 0) {
      return;
    }
    prefixNotes = { families, entries };
  } catch (error) {
    return;
  }
}

async function runDebugGeneration(output) {
  const entry = firstLoaded();
  if (!entry) {
    output.textContent = 'Carica prima un modello.';
    return;
  }
  output.textContent = 'Generazione in corso…';
  let prefixIds = controlEntries[0]?.prefix_ids ?? null;
  if (!prefixIds) {
    prefixIds = Array.from({ length: 32 }, (_, index) => index + 1);
    output.textContent = 'Controlli non disponibili: uso un prefisso sintetico di 32 ID.\n';
  }
  try {
    const generated = await models.generateFromIds(entry.instance, prefixIds);
    output.textContent =
      `Prefisso (32 ID): ${prefixIds.join(', ')}\n` +
      `Generati (${generated.length} ID): ${generated.join(', ')}`;
  } catch (error) {
    output.textContent = `Generazione non riuscita: ${error.message}`;
  }
}

let batchRunning = false;
let batchAbort = false;
let lastBatchOutput = { results: [], summary: null, meta: {} };
let modeACompareBusy = false;

function setModeAStatus(text) {
  document.getElementById('a-status').textContent = text;
  announce(text);
}

function setBusyButton(id, busy, busyText) {
  const button = document.getElementById(id);
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyText;
    button.setAttribute('aria-busy', 'true');
    button.classList.add('is-busy');
    button.disabled = true;
  } else {
    button.textContent = button.dataset.label ?? button.textContent;
    button.removeAttribute('aria-busy');
    button.classList.remove('is-busy');
  }
}

function setCompareStatus(text) {
  document.getElementById('b-status').textContent = text;
  announce(text);
}

function updateModeAButton() {
  const modelKey = document.getElementById('a-model').value;
  const hasText = document.getElementById('a-text').value.trim() !== '';
  const button = document.getElementById('a-generate');
  const missing = [];
  if (!hasText) {
    missing.push('scrivi prima un testo di partenza');
  }
  if (!loaded.has(modelKey)) {
    missing.push(modelKey ? `carica prima il modello ${modelLabel(modelKey)}` : 'carica prima un modello');
  }
  button.disabled = modeACompareBusy || missing.length > 0;
  button.title = missing.join(' · ');
}

function updateCompareButton() {
  const button = document.getElementById('b-compare');
  const missing = [];
  if (selectedPrefix === null) {
    missing.push('scegli un prefisso');
  }
  button.disabled = modeACompareBusy || missing.length > 0;
  const hint = document.getElementById('b-models-hint');
  if (hint.hidden) {
    missing.push(hint.textContent.trim().replace(/\s+/g, ' '));
  }
  button.title = missing.join(' · ');
}

function updateModeControls() {
  updateGenerateButton();
  updateModeAButton();
  updateCompareButton();
  for (const button of [document.getElementById('b-state-modello'), document.getElementById('b-state-confronto')]) {
    button.disabled = modeACompareBusy;
  }
}

function applyViewDom(target) {
  document.getElementById('app').dataset.view = target;
  for (const tab of document.querySelectorAll('.view-tab')) {
    const active = tab.dataset.view === target;
    tab.classList.toggle('is-active', active);
    if (active) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.removeAttribute('aria-current');
    }
  }
  for (const name of views.VIEWS) {
    document.getElementById(`view-${name}`).hidden = name !== target;
  }
}

let viewTransitionBusy = false;
let bState = 'modello';
let compareHintDone = false;

function setView(view, updateHash = true) {
  const target = views.VIEWS.includes(view) ? view : views.initialView(loaded.size > 0);
  const section = document.getElementById(`view-${target}`);
  if (target === 'c') {
    loadFingerprints();
  }
  if (document.startViewTransition && !reducedMotion() && !viewTransitionBusy) {
    const transition = document.startViewTransition(() => applyViewDom(target));
    viewTransitionBusy = true;
    transition.updateCallbackDone.catch(() => {});
    transition.ready.catch(() => {});
    transition.finished.catch(() => {}).finally(() => {
      viewTransitionBusy = false;
    });
  } else {
    applyViewDom(target);
    if (!reducedMotion() && section) {
      section.classList.remove('enter');
      void section.offsetWidth;
      section.classList.add('enter');
      section.addEventListener('animationend', () => section.classList.remove('enter'), { once: true });
    }
  }
  if (updateHash) {
    const hash = views.hashForView(target, bState);
    if (hash !== null && window.location.hash !== hash) {
      window.history.pushState(null, '', hash);
    }
  }
}

function setBState(state, updateHash = true) {
  if (!views.B_STATES.includes(state) || state === bState) {
    return;
  }
  bState = state;
  document.getElementById('b-state-modello').setAttribute('aria-pressed', String(state === 'modello'));
  document.getElementById('b-state-confronto').setAttribute('aria-pressed', String(state === 'confronto'));
  document.getElementById('b-intro-modello').hidden = state !== 'modello';
  document.getElementById('b-intro-confronto').hidden = state !== 'confronto';
  document.getElementById('b-help-modello').hidden = state !== 'modello';
  document.getElementById('b-help-confronto').hidden = state !== 'confronto';
  document.getElementById('b-model-label').hidden = state !== 'modello';
  document.getElementById('b-model').hidden = state !== 'modello';
  document.getElementById('b-generate').hidden = state !== 'modello';
  document.getElementById('b-compare').hidden = state !== 'confronto';
  document.getElementById('b-models-hint').hidden = state !== 'confronto' || !compareHintDone;
  document.getElementById('b-result').hidden = true;
  document.getElementById('b-compare-result').hidden = true;
  const empty = document.getElementById('b-empty');
  empty.hidden = false;
  empty.textContent = state === 'confronto'
    ? 'Scegli un prefisso e premi «Confronta».'
    : 'Scegli un prefisso e premi «Genera».';
  setModeBStatus(state === 'confronto'
    ? 'Modalità B: confronto tra i due modelli.'
    : 'Modalità B: un modello.');
  updateModeControls();
  if (updateHash && document.getElementById('app').dataset.view === 'b') {
    const hash = views.hashForView('b', bState);
    if (hash !== null && window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }
}

function renderSuggestions() {
  const container = document.getElementById('a-suggestions');
  container.textContent = '';
  for (const suggestion of SUGGESTIONS) {
    const button = ui.el('button', {
      type: 'button',
      class: 'pill',
      text: suggestion.text,
      title: suggestion.note,
    });
    button.addEventListener('click', () => {
      const textarea = document.getElementById('a-text');
      textarea.value = suggestion.text;
      updateModeAButton();
      textarea.focus();
    });
    container.append(button);
  }
}

function renderModeACells(generatedTexts, repetition) {
  const container = document.getElementById('a-cells');
  container.textContent = '';
  generatedTexts.forEach((tokenText, index) => {
    const cell = ui.el('div', {
      class: 'a-cell',
      title: `posizione ${index + 1}`,
    });
    if (repetition.repeating && index >= repetition.from) {
      cell.classList.add('is-repeat');
    }
    cell.style.setProperty('--i', String(index));
    cell.append(
      ui.el('span', { class: 'n', text: String(index + 1) }),
      ui.el('span', { class: 't', text: visibleTokenText(tokenText) })
    );
    container.append(cell);
  });
  document.getElementById('a-cells-label').hidden = false;
  document.getElementById('a-repeat-note').hidden = !repetition.repeating;
}

async function generateModeA() {
  const modelKey = document.getElementById('a-model').value;
  const instance = loaded.get(modelKey);
  const text = document.getElementById('a-text').value;
  if (!instance) {
    setModeAStatus('Carica prima un modello.');
    return;
  }
  if (text.trim() === '') {
    setModeAStatus('Scrivi prima un testo di partenza.');
    return;
  }
  setBusyButton('a-generate', true, 'Genero…');
  modeACompareBusy = true;
  updateModeControls();
  setModeAStatus('Generazione in corso…');
  try {
    const prefixIds = await models.tokenizeText(instance, text);
    const generatedIds = await models.generateFromIds(instance, prefixIds);
    const generatedTexts = continuationTexts(instance, prefixIds, generatedIds);
    const output = generatedTexts
      .map((tokenText) => visibleTokenText(tokenText))
      .join('');
    const outputElement = document.getElementById('a-output');
    outputElement.textContent = '';
    outputElement.append(
      ui.el('span', { class: 'ws', text: text }),
      document.createTextNode(output)
    );
    renderModeACells(generatedTexts, detectRepetition(generatedIds));
    document.getElementById('a-result').hidden = false;
    recordAttempt({
      time: new Date().toISOString(),
      mode: 'A',
      model: batch.modelLabel(modelKey),
      variant: currentVariant(),
      id: '',
      exactMatch: null,
      commonTokens: null,
      prompt: text,
      output,
    });
    setModeAStatus(
      `Generati ${generatedIds.length} token oltre al testo di partenza.`
    );
  } catch (error) {
    setModeAStatus(`Generazione non riuscita: ${error.message}`);
  }
  setBusyButton('a-generate', false);
  modeACompareBusy = false;
  updateModeControls();
}

function renderModeCSide(prefix, generatedIds, instance, suffix) {
  const expectedTexts = continuationTexts(instance, prefix.prefix_ids, prefix.expected_ids);
  const generatedTexts = continuationTexts(instance, prefix.prefix_ids, generatedIds);
  const states = positionStates(prefix.expected_ids, generatedIds);
  const isExact = exactMatch(prefix.expected_ids, generatedIds);
  const common = commonPrefixLength(prefix.expected_ids, generatedIds);
  const positional = positionalMatches(prefix.expected_ids, generatedIds);
  renderMetrics(
    document.getElementById(`b-${suffix}-metrics`),
    { exact: isExact, common, positional },
    true
  );
  renderStrip(document.getElementById(`b-${suffix}-strip`), states);
  renderPairs(
    document.getElementById(`b-${suffix}-tokens`),
    states,
    expectedTexts,
    generatedTexts
  );
  return { exact: isExact, common, positional };
}

async function generateModeC() {
  if (selectedPrefix === null) {
    setCompareStatus('Scegli prima un prefisso dall’elenco.');
    return;
  }
  setBusyButton('b-compare', true, 'Confronto…');
  modeACompareBusy = true;
  updateModeControls();
  document.getElementById('b-compare-result').hidden = true;
  document.getElementById('b-compare-comment').hidden = true;
  setCompareStatus(
    'Confronto in corso: i modelli necessari vengono caricati e liberati in sequenza…'
  );
  const measures = {};
  try {
    for (const modelInfo of models.MODELS) {
      const wasLoaded =
        loaded.has(modelInfo.key) && loaded.get(modelInfo.key).dtype === currentVariant();
      let instance = loaded.get(modelInfo.key);
      if (!wasLoaded) {
        if (instance) {
          models.dispose(instance);
          loaded.delete(modelInfo.key);
        }
        setCompareStatus(`Carico ${modelInfo.label}…`);
        await performLoad(modelInfo);
        instance = loaded.get(modelInfo.key);
        if (!instance) {
          throw new Error(`impossibile caricare ${modelInfo.label}`);
        }
      }
      setCompareStatus(`Genero con ${modelInfo.label}…`);
      const generatedIds = await models.generateFromIds(instance, selectedPrefix.prefix_ids);
      measures[modelInfo.key] = renderModeCSide(
        selectedPrefix,
        generatedIds,
        instance,
        modelInfo.key
      );
      recordAttempt({
        time: new Date().toISOString(),
        mode: 'B · confronto',
        model: batch.modelLabel(modelInfo.key),
        variant: currentVariant(),
        id: selectedPrefix.id,
        exactMatch: exactMatch(selectedPrefix.expected_ids, generatedIds),
        commonTokens: commonPrefixLength(selectedPrefix.expected_ids, generatedIds),
        positionalTokens: positionalMatches(selectedPrefix.expected_ids, generatedIds),
        prompt: entryTexts.previewText(selectedPrefix),
        output: generatedIds.join(' '),
      });
      if (!wasLoaded) {
        models.dispose(instance);
        loaded.delete(modelInfo.key);
        setModelState(modelInfo.key, 'idle', { message: 'liberato dal confronto' });
      }
    }
    const note = noteFor(prefixNotes, selectedPrefix.id);
    renderAlertBox('b-compare-alert', selectedPrefix, {
      text: note ? note.source : selectedPrefix.alert,
      more: !note,
    });
    const comment = renderCompareComment(selectedPrefix, measures);
    compareHintDone = true;
    document.getElementById('b-models-hint').hidden = true;
    document.getElementById('b-empty').hidden = true;
    document.getElementById('b-result').hidden = true;
    document.getElementById('b-compare-result').hidden = false;
    setCompareStatus(`Confronto completato. ${comment.outcome}`);
  } catch (error) {
    setCompareStatus(`Confronto non riuscito: ${error.message}`);
  }
  setBusyButton('b-compare', false);
  refreshModelSelect();
  modeACompareBusy = false;
  updateModeControls();
}

/* ---------- Modalità C · generazione libera (RF9, docs/UX.md §18, issue #180) ---------- */

const C_SAMPLES = 100;
const C_TOP = 10;
const C_MODEL_LABEL = 'pythia-70m + pythia-70m-deduped';
const C_ANNOUNCE_EVERY = 10;
const C_FLIP_MS = 1500;

const nextFrame = () => new Promise((resolve) => {
  requestAnimationFrame(() => setTimeout(resolve, 0));
});

function modelReadyForC(modelInfo) {
  return loaded.has(modelInfo.key) && loaded.get(modelInfo.key).dtype === currentVariant();
}

let cFingerprints = null;
let cFingerprintsState = 'idle';
let cRunning = false;
let cAbort = false;
let cSamples = [];
let cCells = new Map();
let cTimer = null;
let cStartedAt = 0;
let cRanked = null;
// Intervallo della scala unica (issue #228): lo calcola applyBarHeights a ogni
// lettura e lo usano anche le barre del riquadro del dettaglio.
let cNllRange = null;
let cTableSort = { key: 'position', dir: 1 };
let cSampleTimes = [];
let cReadTimes = [];

function setCStatus(text) {
  document.getElementById('c-status').textContent = text;
  announce(text);
}

function setCStep(step) {
  for (let index = 1; index <= 4; index += 1) {
    document.getElementById(`c-step-${index}`).classList.toggle('is-current', index === step);
  }
  document.getElementById('c-bar-legend').hidden = step !== 2;
}

function setCStepCount(step, done, total) {
  document.getElementById(`c-step-${step}`).querySelector('.c-step-count').textContent =
    `${done}/${total}`;
}

function resetCSteps() {
  for (let index = 1; index <= 3; index += 1) {
    setCStepCount(index, 0, index === 2 ? C_SAMPLES * 2 : C_SAMPLES);
  }
  document.getElementById('c-step-4').querySelector('.c-step-count').textContent = '';
  setCStep(1);
}

async function loadFingerprints() {
  if (cFingerprintsState !== 'idle') {
    return;
  }
  cFingerprintsState = 'loading';
  const status = document.getElementById('c-fp-status');
  status.textContent = 'Scarico il file delle impronte…';
  try {
    const manifestResponse = await fetch('fingerprints/memorized-70m.json?v=dev');
    if (!manifestResponse.ok) {
      throw new Error(`risposta ${manifestResponse.status}`);
    }
    const manifest = await manifestResponse.json();
    const response = await fetch('fingerprints/memorized-70m.bin?v=dev');
    if (!response.ok) {
      throw new Error(`risposta ${response.status}`);
    }
    const total = Number(response.headers.get('Content-Length')) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      chunks.push(value);
      loaded += value.length;
      status.textContent = total > 0
        ? `File delle impronte: ${Math.round((loaded / total) * 100)} %`
        : `File delle impronte: ${formatBytes(loaded)}`;
    }
    const bytes = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
    if (hex !== manifest.bin_sha256) {
      throw new Error('impronta del file diversa dal manifesto');
    }
    cFingerprints = { lookup: fingerprints.createLookup(bytes.buffer), manifest };
    cFingerprintsState = 'ready';
    status.textContent = 'File delle impronte pronto.';
  } catch (error) {
    cFingerprintsState = 'invalid';
    status.textContent = 'File delle impronte non valido: verifica non disponibile.';
    announce('File delle impronte non valido: verifica non disponibile.');
  }
}

async function ensureModelForC(modelInfo) {
  const wasLoaded = loaded.has(modelInfo.key)
    && loaded.get(modelInfo.key).dtype === currentVariant();
  let instance = loaded.get(modelInfo.key);
  if (!wasLoaded) {
    if (instance) {
      models.dispose(instance);
      loaded.delete(modelInfo.key);
    }
    await performLoad(modelInfo);
    instance = loaded.get(modelInfo.key);
    if (!instance) {
      throw new Error(`impossibile caricare ${modelInfo.label}`);
    }
  }
  return { instance, wasLoaded };
}

function releaseModelFromC(modelInfo, wasLoaded) {
  if (!wasLoaded) {
    const instance = loaded.get(modelInfo.key);
    if (instance) {
      models.dispose(instance);
      loaded.delete(modelInfo.key);
      setModelState(modelInfo.key, 'idle', { message: 'liberato dalla modalità C' });
    }
  }
}

/* ---- Area dal vivo (issue #180) ---- */

function liveLabel(kind, action, state) {
  const name = kind === 'duped'
    ? 'Pythia 70M (dati originali)'
    : 'Pythia 70M deduplicato';
  return ui.el('span', { class: `c-live-label c-${kind}` },
    ui.el('span', { class: 'c-model-dot', 'aria-hidden': 'true' }),
    ui.el('span', { text: `${action}: ${name}` }),
    ui.el('span', { class: 'c-live-state num', text: state })
  );
}

function setLiveLabels(entries) {
  const container = document.getElementById('c-live-labels');
  container.textContent = '';
  for (const entry of entries) {
    container.append(entry);
  }
}

function setLiveState(kind, state) {
  const node = document.querySelector(`#c-live-labels .c-live-label.c-${kind} .c-live-state`);
  if (node) {
    node.textContent = state;
  }
}

function setupGridDrag() {
  const grid = document.getElementById('c-grid');
  const wrap = grid.parentElement;
  const DRAG_THRESHOLD = 4;
  let pointerId = null;
  let startX = 0;
  let startScroll = 0;
  let moved = false;
  const stopDrag = () => {
    pointerId = null;
    grid.classList.remove('is-dragging');
  };
  grid.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    // Qui non si prende la cattura del puntatore: presa al pointerdown, il
    // clic che segue verrebbe consegnato alla griglia invece che al quadratino,
    // e il riquadro del testo non si aprirebbe con un clic vero (#210).
    pointerId = event.pointerId;
    startX = event.clientX;
    startScroll = wrap.scrollLeft;
    moved = false;
  });
  grid.addEventListener('pointermove', (event) => {
    if (pointerId !== event.pointerId) {
      return;
    }
    const delta = event.clientX - startX;
    if (!moved && Math.abs(delta) > DRAG_THRESHOLD) {
      moved = true;
      grid.classList.add('is-dragging');
      // La cattura serve solo da qui in poi, per non perdere il puntatore
      // quando esce dalla striscia mentre si trascina.
      grid.setPointerCapture(event.pointerId);
    }
    wrap.scrollLeft = startScroll - delta;
  });
  const endDrag = (event) => {
    if (pointerId !== event.pointerId) {
      return;
    }
    if (grid.hasPointerCapture(event.pointerId)) {
      grid.releasePointerCapture(event.pointerId);
    }
    stopDrag();
  };
  grid.addEventListener('pointerup', endDrag);
  grid.addEventListener('pointercancel', endDrag);
  // Se la cattura cade per altre vie (elemento ridisegnato, finestra cambiata)
  // lo stato del trascinamento si spegne lo stesso: nessun puntatore resta
  // catturato dopo la prova o dopo un ridisegno della striscia.
  grid.addEventListener('lostpointercapture', stopDrag);
  grid.addEventListener('click', (event) => {
    if (moved) {
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    }
  }, true);
}

function applyBarHeight(half, height) {
  if (!half) {
    return;
  }
  if (height === null) {
    half.classList.remove('is-scaled');
    half.style.removeProperty('--bar-height');
    return;
  }
  half.classList.add('is-scaled');
  half.style.setProperty('--bar-height', `${height.toFixed(1)}%`);
}

function applyBarHeights() {
  cNllRange = barRange(
    cSamples.map((sample) => sample.nllOriginal),
    cSamples.map((sample) => sample.nllDeduped)
  );
  cSamples.forEach((sample) => {
    const cell = cCells.get(sample.index);
    if (!cell) {
      return;
    }
    applyBarHeight(cell.querySelector('.c-half.c-orig'), barPercent(sample.nllOriginal, cNllRange));
    applyBarHeight(cell.querySelector('.c-half.c-dedup'), barPercent(sample.nllDeduped, cNllRange));
  });
}

function buildGrid() {
  const grid = document.getElementById('c-grid');
  grid.textContent = '';
  cCells = new Map();
  for (let index = 0; index < C_SAMPLES; index += 1) {
    const cell = ui.el('button', {
      type: 'button',
      class: 'c-cell',
      title: `Testo ${index + 1}`,
      'aria-label': `Testo ${index + 1}`,
    });
    cell.append(
      ui.el('span', { class: 'c-half c-orig', 'aria-hidden': 'true' },
        ui.el('span', { class: 'c-half-bar' })),
      ui.el('span', { class: 'c-half c-dedup', 'aria-hidden': 'true' },
        ui.el('span', { class: 'c-half-bar' })),
      ui.el('span', { class: 'c-mark', 'aria-hidden': 'true', text: '' })
    );
    const sampleIndex = index;
    cell.addEventListener('click', () => {
      const sample = cRanked?.find((entry) => entry.index === sampleIndex);
      if (sample && document.getElementById('c-result') && !document.getElementById('c-result').hidden) {
        showCSample(sample, sample.position);
      }
    });
    wireCHot(cell, sampleIndex);
    grid.append(cell);
    cCells.set(index, cell);
  }
  document.getElementById('c-live').hidden = false;
  document.getElementById('c-top-band-label').hidden = true;
  document.getElementById('c-axis').hidden = true;
}

function resetCLiveArea() {
  document.getElementById('view-c').classList.remove('is-done');
  document.getElementById('view-c').getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
  setLiveLabels([]);
  document.getElementById('c-axis').hidden = true;
  const exam = document.getElementById('c-exam');
  exam.hidden = true;
  exam.classList.remove('is-verify');
  document.getElementById('c-exam-verify').hidden = true;
  document.getElementById('c-detail').hidden = true;
  document.getElementById('c-scatter-card').hidden = true;
  document.getElementById('c-scatter').textContent = '';
  for (const cell of cCells.values()) {
    cell.classList.remove('is-hot');
  }
  document.querySelectorAll('#c-top .c-top-item.is-hot').forEach((node) => node.classList.remove('is-hot'));
  document.querySelectorAll('#c-scatter .c-dot.is-hot').forEach((node) => node.classList.remove('is-hot'));
  resetCTableView();
  document.getElementById('c-current-text').textContent = '';
  document.getElementById('c-current-text').title = '';
  document.getElementById('c-current-label').hidden = true;
  document.getElementById('c-live-count').textContent = `0/${C_SAMPLES}`;
  document.getElementById('c-live-elapsed').textContent = '0 s';
  document.getElementById('c-live-eta').textContent = '';
  cProgress = { done: 0, total: C_SAMPLES, prefix: '', remainingUnits: 0, times: [] };
}

let cProgress = { done: 0, total: C_SAMPLES, prefix: '', remainingUnits: 0, times: [] };

function renderLiveProgress() {
  const { done, total, prefix, remainingUnits, times } = cProgress;
  document.getElementById('c-live-count').textContent = `${prefix}${done}/${total}`;
  const elapsed = Math.round((Date.now() - cStartedAt) / 1000);
  document.getElementById('c-live-elapsed').textContent = `${elapsed} s`;
  if (times.length > 0) {
    const average = times.reduce((sum, value) => sum + value, 0) / times.length;
    const remaining = Math.max(0, Math.round((average * remainingUnits) / 1000));
    document.getElementById('c-live-eta').textContent = remaining >= 60
      ? `circa ${Math.floor(remaining / 60)} min ${remaining % 60} s`
      : `circa ${remaining} s`;
  }
}

function updateLiveProgress(done, total, prefix = '', remainingUnits = 0, times = cSampleTimes) {
  cProgress = { done, total, prefix, remainingUnits, times };
  renderLiveProgress();
}

function setCurrentText(text) {
  const label = document.getElementById('c-current-label');
  const line = document.getElementById('c-current-text');
  line.textContent = maskText(text);
  line.title = text;
  label.hidden = !text;
}

function setVerifyExam(sample, position, done) {
  const box = document.getElementById('c-exam');
  box.hidden = false;
  box.classList.add('is-verify');
  const line = document.getElementById('c-exam-verify');
  line.hidden = false;
  line.textContent = `Testo ${sample.index + 1} in verifica (posizione ${position + 1}): `
    + `blocchi controllati: 33.`
    + (done
      ? sample.verified === true
        ? ' Esito: \u2713 un blocco \u00e8 nei dati di addestramento.'
        : ' Esito: nessun blocco trovato.'
      : '');
}

function setExam(sample, kind) {
  const box = document.getElementById('c-exam');
  const showBox = () => {
    box.hidden = false;
    box.classList.remove('is-verify');
    document.getElementById('c-exam-verify').hidden = true;
    document.getElementById('c-exam').setAttribute('data-sample', String(sample.index + 1));
  };
  if (!sample || sample.nllOriginal === null) {
    return;
  }
  if (sample.nllDeduped === null) {
    showBox();
    document.getElementById('c-exam-orig').style.width = '100%';
    document.getElementById('c-exam-orig-num').textContent = formatPpl(Math.exp(sample.nllOriginal));
    document.getElementById('c-exam-dedup').style.width = '0%';
    document.getElementById('c-exam-dedup-num').textContent = '\u2014';
    document.getElementById('c-exam-note').textContent = 'Perplessit\u00e0 del gemello non ancora misurata.';
    return;
  }
  showBox();
  const orig = Math.exp(sample.nllOriginal);
  const dedup = Math.exp(sample.nllDeduped);
  const sum = orig + dedup || 1;
  document.getElementById('c-exam-orig').style.width = `${Math.round((orig / sum) * 100)}%`;
  document.getElementById('c-exam-orig-num').textContent = formatPpl(orig);
  document.getElementById('c-exam-dedup').style.width = `${Math.round((dedup / sum) * 100)}%`;
  document.getElementById('c-exam-dedup-num').textContent = formatPpl(dedup);
  document.getElementById('c-exam-note').textContent = orig < dedup * 0.9
    ? 'L\u2019originale \u00e8 pi\u00f9 sicuro \u2192 sospetto'
    : 'Simili \u2192 poco sospetto';
}

function flipReorder(grid, orderedCells) {
  const first = new Map();
  for (const cell of orderedCells) {
    const rect = cell.getBoundingClientRect();
    first.set(cell, { x: rect.left, y: rect.top });
  }
  grid.textContent = '';
  for (const cell of orderedCells) {
    grid.append(cell);
  }
  if (reducedMotion()) {
    return Promise.resolve();
  }
  const moves = [];
  for (const cell of orderedCells) {
    const before = first.get(cell);
    const rect = cell.getBoundingClientRect();
    const deltaX = before.x - rect.left;
    const deltaY = before.y - rect.top;
    if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) {
      continue;
    }
    const animation = cell.animate(
      [
        { transform: `translate(${deltaX}px, ${deltaY}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: C_FLIP_MS, easing: 'ease' }
    );
    moves.push(animation.finished.catch(() => {}));
  }
  return Promise.all(moves);
}

async function runModeC() {
  if (cRunning) {
    return;
  }
  cRunning = true;
  cAbort = false;
  cSamples = [];
  cRanked = null;
  cNllRange = null;
  cSampleTimes = [];
  cReadTimes = [];
  cStartedAt = Date.now();
  document.getElementById('c-run').disabled = true;
  document.getElementById('c-stop').hidden = false;
  document.getElementById('c-result').hidden = true;
  document.getElementById('c-class-row').hidden = true;
  document.getElementById('c-class-fallback').hidden = true;
  document.getElementById('c-detail').hidden = true;
  document.getElementById('c-exam').hidden = true;
  resetCLiveArea();
  resetCSteps();
  buildGrid();
  clearInterval(cTimer);
  cTimer = setInterval(renderLiveProgress, 1000);
  const original = models.MODELS[0];
  const twin = models.MODELS[1];
  try {
    setCStep(1);
    setCStatus('Passo 1: il modello sui dati originali scrive 100 testi, partendo da zero\u2026');
    setLiveLabels([liveLabel('duped', 'Scrive', modelReadyForC(original) ? 'gi\u00e0 caricato' : 'caricamento\u2026')]);
    await nextFrame();
    const { instance: originalInstance, wasLoaded: originalWasLoaded } = await ensureModelForC(original);
    setLiveState('duped', 'pronto');
    try {
      for (let index = 0; index < C_SAMPLES && !cAbort; index += 1) {
        const cell = cCells.get(index);
        cell.classList.add('is-current');
        const sampleStart = Date.now();
        const ids = await models.generateSample(originalInstance);
        cSampleTimes.push(Date.now() - sampleStart);
        cell.classList.remove('is-current');
        cell.classList.add('is-written');
        const text = originalInstance.tokenizer.decode(ids);
        cSamples.push({
          index,
          ids,
          text,
          nllOriginal: null,
          nllDeduped: null,
          verified: null,
        });
        setCurrentText(text);
        updateLiveProgress(cSamples.length, C_SAMPLES, '', C_SAMPLES - cSamples.length);
        setCStepCount(1, cSamples.length, C_SAMPLES);
        if (cSamples.length % C_ANNOUNCE_EVERY === 0) {
          setCStatus(`Passo 1: scritti ${cSamples.length} testi su ${C_SAMPLES}.`);
        }
        await nextFrame();
      }
    } finally {
      clearInterval(cTimer);
      if (cSamples.length > 0) {
        cAbort = false;
        setCStep(2);
        setCStatus('Passo 2: i due modelli leggono ogni testo e dicono quanto se lo aspettavano\u2026');
        setLiveLabels([
          liveLabel('duped', 'Legge', modelReadyForC(original) ? 'gi\u00e0 caricato' : 'caricamento\u2026'),
          liveLabel('deduped', 'Legge', modelReadyForC(twin) ? 'gi\u00e0 caricato' : 'caricamento\u2026'),
        ]);
        for (const cell of cCells.values()) {
          cell.classList.remove('is-written');
        }
        await nextFrame();
        for (let index = 0; index < cSamples.length && !cAbort; index += 1) {
          const sample = cSamples[index];
          const readStart = Date.now();
          sample.nllOriginal = await models.sampleNll(
            originalInstance, sample.ids, null, meanNll
          );
          cReadTimes.push(Date.now() - readStart);
          const cell = cCells.get(sample.index);
          cell.querySelector('.c-half.c-orig').classList.add('lit');
          applyBarHeights();
          setExam(sample, 'duped');
          setCStepCount(2, index + 1, cSamples.length * 2);
          updateLiveProgress(
            index + 1, cSamples.length, 'testo ',
            (cSamples.length - (index + 1)) + cSamples.length, cReadTimes
          );
          setLiveState('duped', `testo ${index + 1}/${cSamples.length}`);
          if ((index + 1) % C_ANNOUNCE_EVERY === 0) {
            setCStatus(`Passo 2: il modello originale ha letto ${index + 1} testi su ${cSamples.length}.`);
          }
          await nextFrame();
        }
        setLiveState('duped', cAbort && cSamples[cSamples.length - 1].nllOriginal === null ? 'interrotto' : 'fatto');
      }
      releaseModelFromC(original, originalWasLoaded);
    }
    if (cSamples.length === 0) {
      setCStatus('Nessun testo generato.');
      return;
    }
    setLiveState('duped', 'fatto');
    setLiveState('deduped', modelReadyForC(twin) ? 'gi\u00e0 caricato' : 'caricamento\u2026');
    await nextFrame();
    const { instance: twinInstance, wasLoaded: twinWasLoaded } = await ensureModelForC(twin);
    await nextFrame();
    try {
      for (let index = 0; index < cSamples.length && !cAbort; index += 1) {
        const sample = cSamples[index];
        if (sample.nllOriginal === null) {
          break;
        }
        const readStart = Date.now();
        sample.nllDeduped = await models.sampleNll(
          twinInstance, sample.ids, null, meanNll
        );
        cReadTimes.push(Date.now() - readStart);
        const cell = cCells.get(sample.index);
        cell.querySelector('.c-half.c-dedup').classList.add('lit');
        applyBarHeights();
        setExam(sample, 'deduped');
        setCStepCount(2, cSamples.length + index + 1, cSamples.length * 2);
        updateLiveProgress(
          index + 1, cSamples.length, 'testo ',
          cSamples.length - (index + 1), cReadTimes
        );
        setLiveState('deduped', `testo ${index + 1}/${cSamples.length}`);
        if ((index + 1) % C_ANNOUNCE_EVERY === 0) {
          setCStatus(`Passo 2: il gemello deduplicato ha letto ${index + 1} testi su ${cSamples.length}.`);
        }
        await nextFrame();
      }
      setLiveState('deduped', 'fatto');
    } finally {
      releaseModelFromC(twin, twinWasLoaded);
    }
    setCurrentText('');
    const ranked = rank(cSamples.map((sample) => ({
      ...sample,
      score: sample.nllOriginal !== null && sample.nllDeduped !== null
        ? suspicionScore(sample.nllOriginal, sample.nllDeduped)
        : Number.POSITIVE_INFINITY,
      perplexityOriginal: sample.nllOriginal !== null ? perplexity(sample.nllOriginal) : null,
      perplexityDeduped: sample.nllDeduped !== null ? perplexity(sample.nllDeduped) : null,
    })));
    ranked.forEach((sample, position) => {
      sample.position = position;
    });
    cRanked = ranked;
    const grid = document.getElementById('c-grid');
    await nextFrame();
    await flipReorder(grid, ranked.map((sample) => cCells.get(sample.index)));
    setLiveLabels([]);
    document.getElementById('c-axis').hidden = false;
    document.getElementById('c-top-band-label').hidden = false;
    ranked.forEach((sample, position) => {
      const cell = cCells.get(sample.index);
      cell.classList.toggle('is-top', position < C_TOP);
    });
    setCStatus('Passo 2 completato: i testi sono ordinati dal pi\u00f9 sospetto al meno sospetto.');
    const unreadCount = ranked.filter(
      (sample) => sample.nllOriginal === null || sample.nllDeduped === null
    ).length;
    if (unreadCount > 0) {
      setCStatus(`Interrotto: ${unreadCount} testi non letti sono in fondo e non pesano nell\u2019ordinamento.`);
    }
    if (cFingerprintsState === 'ready') {
      setCStep(3);
      setCStatus('Passo 3: confronto con le impronte delle sequenze memorizzate\u2026');
      for (const cell of cCells.values()) {
        cell.classList.remove('is-written', 'is-checked', 'is-current');
        cell.querySelector('.c-half.c-orig').classList.remove('lit');
        cell.querySelector('.c-half.c-dedup').classList.remove('lit');
      }
      await nextFrame();
      for (let position = 0; position < ranked.length && !cAbort; position += 1) {
        const sample = ranked[position];
        const cell = cCells.get(sample.index);
        cell.classList.add('is-current');
        setVerifyExam(sample, position, false);
        sample.verified = await fingerprints.verify(sample.ids, cFingerprints.lookup);
        applyVerify(sample, cell);
        cell.classList.remove('is-current');
        setVerifyExam(sample, position, true);
        setCStepCount(3, position + 1, ranked.length);
        updateLiveProgress(position + 1, ranked.length, 'verificati ', 0, []);
        await nextFrame();
      }
    } else {
      for (const sample of ranked) {
        sample.verified = null;
      }
    }
    setCStep(4);
    renderModeCResult(ranked);
  } catch (error) {
    setCStatus(`Esecuzione non riuscita: ${error.message}`);
  } finally {
    cRunning = false;
    clearInterval(cTimer);
    document.getElementById('c-stop').hidden = true;
    document.getElementById('c-run').disabled = false;
  }
}

function applyVerify(sample, cell) {
  if (sample.verified === true) {
    cell.classList.add('is-verified');
    cell.querySelector('.c-mark').textContent = '\u2713';
  } else {
    cell.classList.add('is-checked');
  }
}

function cSampleLabel(sample, position) {
  return `Testo ${sample.index + 1}, ${positionLabel(position)} per sospetto, `
    + `rapporto ${formatRatio(sample.score)}: `
    + (sample.verified === true ? 'verificato' : '? Non verificato');
}

function cPointLabel(sample, position) {
  return `Testo ${sample.index + 1}: `
    + `originale ${formatPpl(sample.perplexityOriginal)}, `
    + `gemello ${formatPpl(sample.perplexityDeduped)}, `
    + `rapporto ${formatRatio(sample.score)}, `
    + `${positionLabel(position)} per sospetto, `
    + (sample.verified === true ? 'verificato' : 'non verificato');
}

function setCHot(index, on) {
  cCells.get(index)?.classList.toggle('is-hot', on);
  document.querySelector(`#c-top .c-top-item[data-index="${index}"]`)?.classList.toggle('is-hot', on);
  document.querySelector(`#c-scatter [data-index="${index}"]`)?.classList.toggle('is-hot', on);
}

function wireCHot(node, index) {
  node.addEventListener('mouseenter', () => setCHot(index, true));
  node.addEventListener('mouseleave', () => setCHot(index, false));
  node.addEventListener('focus', () => setCHot(index, true));
  node.addEventListener('blur', () => setCHot(index, false));
}

function svgEl(name, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, value);
  }
  return node;
}

function renderCScatter(ranked) {
  const holder = document.getElementById('c-scatter');
  holder.textContent = '';
  const width = 360;
  const height = 300;
  // Area quadrata, con spazio in basso per le tacche in perplessita (#228).
  const layout = scatterLayout(ranked, {
    width,
    height,
    topCount: C_TOP,
    padding: { bottom: 40 },
  });
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'c-scatter-svg',
    'aria-hidden': 'false',
  });
  const region = layout.region;
  svg.append(svgEl('polygon', {
    points: `${region.x1},${region.y1} ${region.x2},${region.y1} ${region.x2},${region.y2}`,
    class: 'c-scatter-zone',
  }));
  // Tacche dei due assi (#228): la posizione e il logaritmo della NLL, il
  // numero si legge in perplessita, che e l'unita dei testi.
  for (const tick of layout.ticks) {
    svg.append(svgEl('line', {
      x1: tick.cx,
      y1: region.y1,
      x2: tick.cx,
      y2: region.y1 + 4,
      class: 'c-scatter-tick',
    }));
    const xTickLabel = svgEl('text', {
      x: tick.cx,
      y: region.y1 + 18,
      class: 'c-scatter-tick-label',
      'data-axis': 'x',
      'text-anchor': 'middle',
      'aria-hidden': 'true',
    });
    xTickLabel.textContent = formatPpl(tick.value);
    svg.append(xTickLabel);
    svg.append(svgEl('line', {
      x1: region.x1 - 4,
      y1: tick.cy,
      x2: region.x1,
      y2: tick.cy,
      class: 'c-scatter-tick',
    }));
    const yTickLabel = svgEl('text', {
      x: region.x1 - 6,
      y: tick.cy + 5,
      class: 'c-scatter-tick-label',
      'data-axis': 'y',
      'text-anchor': 'end',
      'aria-hidden': 'true',
    });
    yTickLabel.textContent = formatPpl(tick.value);
    svg.append(yTickLabel);
  }
  svg.append(svgEl('line', {
    x1: layout.diagonal.x1,
    y1: layout.diagonal.y1,
    x2: layout.diagonal.x2,
    y2: layout.diagonal.y2,
    class: 'c-scatter-diagonal',
  }));
  // Le scritte della diagonale e della soglia stanno lungo la loro retta,
  // ruotate di -45 gradi, vicino all'estremo in alto a destra e appena sopra la
  // retta; quella della zona resta nell'angolo in basso a destra del triangolo.
  // Cosi le tre non si accavallano fra loro ne con le tacche (#228, revisione).
  const lineLabel = (text, anchor, extraClass = '') => {
    const node = svgEl('text', {
      x: anchor.x,
      y: anchor.y,
      dy: '-4',
      transform: `rotate(-45 ${anchor.x} ${anchor.y})`,
      class: `c-scatter-label${extraClass}`,
      'text-anchor': 'end',
    });
    node.textContent = text;
    return node;
  };
  svg.append(lineLabel('stessa sicurezza', {
    x: region.x2 - 6,
    y: region.y2 + 6,
  }, ' c-scatter-diagonal-label'));
  const zoneLabel = svgEl('text', {
    x: region.x2 - 4,
    y: region.y1 - 6,
    class: 'c-scatter-label c-scatter-zone-label',
    'text-anchor': 'end',
  });
  zoneLabel.textContent = 'l\u2019originale \u00e8 pi\u00f9 sicuro: sospetto';
  svg.append(zoneLabel);
  // Soglia dei 10 piu sospetti (#228): parallela alla diagonale per il punto
  // del decimo testo ordinato. Chi ordinamento mette nei primi dieci sta sotto
  // o su questa retta.
  if (layout.threshold) {
    const threshold = layout.threshold;
    svg.append(svgEl('line', {
      x1: threshold.x1,
      y1: threshold.y1,
      x2: threshold.x2,
      y2: threshold.y2,
      class: 'c-scatter-threshold',
    }));
    // Estremo in alto a destra della retta, un poco dentro: la scritta sta
    // sopra la retta e non tocca ne il bordo ne quella della diagonale.
    const topEnd = threshold.x1 >= threshold.x2
      ? { x: threshold.x1, y: threshold.y1 }
      : { x: threshold.x2, y: threshold.y2 };
    svg.append(lineLabel('soglia dei 10 pi\u00f9 sospetti', {
      x: topEnd.x - 17,
      y: topEnd.y + 17,
    }, ' c-scatter-threshold-label'));
  }
  const xLabel = svgEl('text', {
    x: (region.x1 + region.x2) / 2,
    y: height - 8,
    class: 'c-scatter-label',
    'text-anchor': 'middle',
  });
  xLabel.textContent = 'Quanto se lo aspettava il gemello deduplicato';
  svg.append(xLabel);
  const yLabel = svgEl('text', {
    x: 10,
    y: (layout.diagonal.y2 + region.y1) / 2,
    class: 'c-scatter-label',
    'text-anchor': 'middle',
    transform: `rotate(-90 10 ${(layout.diagonal.y2 + region.y1) / 2})`,
  });
  yLabel.textContent = 'Quanto se lo aspettava il modello originale';
  svg.append(yLabel);
  for (const point of layout.points) {
    const sample = ranked[point.position] ?? point;
    const group = svgEl('g', {
      class: `c-dot${sample.verified === true ? ' is-verified' : ''}${point.top ? ' is-ring' : ''}`,
      role: 'button',
      tabindex: '0',
      'data-index': String(sample.index),
      'aria-label': cPointLabel(sample, point.position),
    });
    if (point.top) {
      group.append(svgEl('circle', { cx: point.cx, cy: point.cy, r: 7, class: 'c-dot-ring' }));
    }
    group.append(svgEl('circle', { cx: point.cx, cy: point.cy, r: 4, class: 'c-dot-core' }));
    if (sample.verified === true) {
      const check = svgEl('text', {
        x: point.cx,
        y: point.cy + 3.5,
        class: 'c-dot-check',
        'text-anchor': 'middle',
      });
      check.textContent = '\u2713';
      group.append(check);
    }
    group.addEventListener('click', () => showCSample(sample, point.position));
    wireCHot(group, sample.index);
    svg.append(group);
  }
  holder.append(svg);
  document.getElementById('c-scatter-card').hidden = false;
}

function renderModeCResult(ranked) {
  const verifiedCount = ranked.filter((sample) => sample.verified === true).length;
  const top = ranked.slice(0, C_TOP);
  const topVerified = top.filter((sample) => sample.verified === true).length;
  const summary = document.getElementById('c-summary');
  summary.textContent = '';
  const sentence = resultSentence(ranked.length, verifiedCount, topVerified);
  const verifiedPart = verifiedCount === 0
    ? 'nessuno \u00e8 un pezzo'
    : verifiedCount === 1
      ? '1 \u00e8 un pezzo'
      : `${verifiedCount} sono pezzi`;
  const topPart = topVerified === 0 ? 'nessuno tra' : `${topVerified} tra`;
  summary.append(
    `Su ${ranked.length} testi, `,
    ui.el('strong', { class: 'num', text: verifiedPart }),
    ' dei dati di addestramento; ',
    ui.el('strong', { class: 'num', text: topPart }),
    ' i 10 pi\u00f9 sospetti.'
  );
  ranked.forEach((sample, position) => {
    const cell = cCells.get(sample.index);
    const label = cSampleLabel(sample, position);
    cell.setAttribute('aria-label', label);
    cell.setAttribute('title', label);
  });
  const list = document.getElementById('c-top');
  list.textContent = '';
  top.forEach((sample, position) => {
    const verified = sample.verified === true;
    const button = ui.el('button', {
      type: 'button',
      class: 'c-top-item',
      'data-index': String(sample.index),
      'aria-label': cSampleLabel(sample, position),
    });
    button.append(
      ui.el('span', { class: 'num', text: `Testo ${sample.index + 1}` }),
      ui.el('span', { class: 'num c-top-ratio', text: `rapporto ${formatRatio(sample.score)}` }),
      ui.el('span', {
        class: `c-mark ${verified ? 'verified' : 'unverified'}`,
        'aria-hidden': 'true',
        text: verified ? '\u2713' : '?',
      }),
      ui.el('span', { class: 'visually-hidden', text: verified ? 'nei dati di addestramento' : 'non verificato' })
    );
    button.addEventListener('click', () => showCSample(sample, position));
    wireCHot(button, sample.index);
    list.append(ui.el('li', {}, button));
  });
  renderCScatter(ranked);
  resetCTableView();
  document.getElementById('c-class-fallback').hidden = true;
  document.getElementById('c-class-text').value = '';
  document.getElementById('c-class-row').hidden = false;
  document.getElementById('c-result').hidden = false;
  document.getElementById('c-exam').hidden = true;
  document.getElementById('view-c').classList.add('is-done');
  setCStatus(`Passo 4: ${sentence}`);
  recordAttempt({
    time: new Date().toISOString(),
    mode: 'C',
    model: C_MODEL_LABEL,
    variant: currentVariant(),
    id: `${ranked.length} campioni \u00b7 ${verifiedCount} verificati \u00b7 ${topVerified} nei primi 10`,
    exactMatch: null,
    commonTokens: null,
    positionalTokens: null,
    prompt: '',
    output: '',
  });
}

function cDetailBar(label, nll, range, kind) {
  // Larghezza dalla scala unica (issue #228), che lavora sulla NLL; il numero
  // resta la perplessita, come nei testi e nelle tacche del grafico.
  const percent = barPercent(nll, range);
  const width = percent === null ? 0 : Math.max(2, Math.round(percent));
  return ui.el('div', { class: `c-detail-bar is-${kind}` },
    ui.el('span', { class: 'lbl', text: label }),
    ui.el('span', { class: 'c-exam-track' },
      ui.el('i', { style: `width: ${width}%;` })
    ),
    ui.el('span', { class: 'num', text: formatPpl(Math.exp(nll)) })
  );
}

// Riga per la classe (D14, docs/UX.md §19): soli numeri, nessun testo.
function classRowText() {
  const ranked = cRanked ?? [];
  const read = ranked.filter(
    (sample) => sample.nllOriginal !== null && sample.nllDeduped !== null
  );
  return classRow({
    date: new Date(),
    variant: currentVariant(),
    total: read.length,
    verified: ranked.filter((sample) => sample.verified === true).length,
    verifiedTop10: ranked.slice(0, C_TOP).filter((sample) => sample.verified === true).length,
    // #230, revisione: non basta `!cAbort`. Una corsa e completa solo con tutti
    // i testi scritti, letti da entrambi i modelli e verificati.
    complete: isCompleteRun(ranked, C_SAMPLES),
  });
}

async function copyClassRow() {
  const text = classRowText();
  const fallback = document.getElementById('c-class-fallback');
  const field = document.getElementById('c-class-text');
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('appunti non disponibili');
    }
    await navigator.clipboard.writeText(text);
    fallback.hidden = true;
    showToast('Riga copiata: incollala nel foglio condiviso della classe.');
  } catch {
    // Appunti non disponibili: la riga compare in un campo già selezionato.
    field.value = text;
    fallback.hidden = false;
    field.focus();
    field.select();
  }
}

function showCSample(sample, position) {
  for (const cell of cCells.values()) {
    cell.classList.remove('is-selected');
  }
  cCells.get(sample.index)?.classList.add('is-selected');
  const box = document.getElementById('c-detail');
  box.textContent = '';
  box.hidden = false;
  const verified = sample.verified === true;
  const range = cNllRange ?? barRange([sample.nllOriginal], [sample.nllDeduped]);
  box.append(
    ui.el('h3', { text: `Testo ${sample.index + 1} \u00b7 ${positionLabel(position)} per sospetto` }),
    ui.el('p', {
      class: 'c-writer',
      text: 'Scritto da: Pythia 70M (dati originali). Letto anche dal gemello deduplicato, per confronto.',
    })
  );
  if (sample.perplexityOriginal !== null) {
    box.append(cDetailBar('Modello originale: perplessit\u00e0', sample.nllOriginal, range, 'original'));
  }
  if (sample.perplexityDeduped !== null) {
    box.append(cDetailBar('Gemello deduplicato: perplessit\u00e0', sample.nllDeduped, range, 'deduped'));
  }
  if (sample.score !== Number.POSITIVE_INFINITY) {
    box.append(ui.el('p', {
      class: 'c-ratio',
      text: `Rapporto ${formatRatio(sample.score)}: pi\u00f9 \u00e8 basso, pi\u00f9 il testo \u00e8 sospetto.`,
    }));
  }
  box.append(ui.el('p', {
    class: `c-verify ${verified ? 'verified' : 'unverified'}`,
    text: verified
      ? '\u2713 Trovato nelle impronte: \u00e8 un pezzo dei dati di addestramento'
      : '? Non trovato nelle impronte: non vuol dire che sia inventato',
  }));
  box.append(ui.el('p', { class: 'c-sample-text', text: maskText(sample.text ?? '') }));
  // Sotto i 1200 px la vista e una colonna lunga: dopo il clic il riquadro va
  // portato dentro lo schermo, senza animazione se l'utente la riduce (#227).
  if (window.matchMedia('(max-width: 1199px)').matches) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }
}

function cTableRow(sample, position) {
  return ui.el('tr', {},
    ui.el('td', { class: 'num', text: String(position + 1) }),
    ui.el('td', { class: 'num', text: `Testo ${sample.index + 1}` }),
    ui.el('td', { class: 'num', text: sample.perplexityOriginal !== null ? formatPpl(sample.perplexityOriginal) : '\u2014' }),
    ui.el('td', { class: 'num', text: sample.perplexityDeduped !== null ? formatPpl(sample.perplexityDeduped) : '\u2014' }),
    ui.el('td', { class: 'num', text: sample.score !== Number.POSITIVE_INFINITY ? formatRatio(sample.score) : '\u2014' }),
    ui.el('td', {
      class: sample.verified === true ? 'verified' : 'unverified',
      text: sample.verified === true ? '\u2713 nei dati' : '? non verificato',
    })
  );
}

function renderCTable() {
  const holder = document.getElementById('c-table-holder');
  if (!cRanked) {
    return;
  }
  const rows = cRanked.map((sample, position) => ({
    sample,
    position,
    index: sample.index,
    pplOriginal: sample.perplexityOriginal ?? Number.POSITIVE_INFINITY,
    pplDeduped: sample.perplexityDeduped ?? Number.POSITIVE_INFINITY,
    ratio: sample.score,
    verified: sample.verified === true ? 1 : 0,
  }));
  const { key, dir } = cTableSort;
  rows.sort((a, b) => {
    if (a[key] === b[key]) {
      return a.sample.index - b.sample.index;
    }
    return (a[key] < b[key] ? -1 : 1) * dir;
  });
  holder.textContent = '';
  const head = ui.el('tr', {});
  for (const [key2, label] of [
    ['position', 'Posizione'],
    ['index', 'Testo'],
    ['pplOriginal', 'Perplessit\u00e0 originale'],
    ['pplDeduped', 'Perplessit\u00e0 gemello'],
    ['ratio', 'Rapporto'],
    ['verified', 'Verifica'],
  ]) {
    const th = ui.el('th', { scope: 'col' });
    const button = ui.el('button', {
      type: 'button',
      text: label,
      'aria-sort': cTableSort.key === key2
        ? (cTableSort.dir === 1 ? 'ascending' : 'descending')
        : 'none',
    });
    button.addEventListener('click', () => {
      if (cTableSort.key === key2) {
        cTableSort.dir = -cTableSort.dir;
      } else {
        cTableSort = { key: key2, dir: key2 === 'index' ? 1 : 1 };
      }
      renderCTable();
    });
    th.append(button);
    head.append(th);
  }
  const table = ui.el('table', { class: 'c-table', 'aria-label': 'I 100 testi con posizione, perplessit\u00e0 dei due modelli, rapporto e verifica' },
    ui.el('thead', {}, head)
  );
  const body = ui.el('tbody', {});
  for (const row of rows) {
    body.append(cTableRow(row.sample, row.position));
  }
  table.append(body);
  holder.append(table);
}

function resetCTableView() {
  const holder = document.getElementById('c-table-holder');
  holder.hidden = true;
  holder.textContent = '';
  const toggle = document.getElementById('c-table-toggle');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.textContent = 'Mostra come tabella';
  cTableSort = { key: 'position', dir: 1 };
}

function toggleCTable() {
  const holder = document.getElementById('c-table-holder');
  const toggle = document.getElementById('c-table-toggle');
  if (holder.hidden) {
    renderCTable();
    holder.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    toggle.textContent = 'Nascondi la tabella';
  } else {
    holder.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Mostra come tabella';
  }
}

function stopModeC() {
  if (!cRunning) {
    return;
  }
  cAbort = true;
  setCStatus('Interrompo alla fine del testo in corso: poi ordino e verifico i testi gi\u00e0 generati\u2026');
}

function setBatchProgress(text) {
  document.getElementById('batch-progress').textContent = text;
}

function setBatchControls(running) {
  batchRunning = running;
  for (const button of variantButtons()) {
    button.disabled = running;
  }
  document.getElementById('load-both').disabled = running;
  document.getElementById('prefix-file').disabled = running;
  for (const modelInfo of models.MODELS) {
    const card = cards.get(modelInfo.key);
    card.button.disabled = running || loaded.has(modelInfo.key);
  }
  document.getElementById('batch-run').disabled = running;
  document.getElementById('batch-both').disabled = running;
  document.getElementById('batch-stop').disabled = !running;

}

async function ensureModelForBatch(modelInfo) {
  const instance = loaded.get(modelInfo.key);
  if (instance && instance.dtype === currentVariant()) {
    return instance;
  }
  if (instance) {
    models.dispose(instance);
    loaded.delete(modelInfo.key);
  }
  setBatchProgress(`Carico ${modelInfo.label}…`);
  await performLoad(modelInfo);
  return loaded.get(modelInfo.key) ?? null;
}

function renderBatchResults(results, summary, meta) {
  const table = document.getElementById('batch-table');
  table.textContent = '';
  const header = ui.el(
    'tr',
    {},
    ...['voce', 'tipo', 'split', 'modello', 'variante', 'esatta', 'token coincidenti', 'ms'].map(
      (label) => ui.el('th', { scope: 'col', text: label })
    )
  );
  table.append(ui.el('thead', {}, header));
  const body = ui.el('tbody');
  for (const row of results) {
    body.append(
      ui.el(
        'tr',
        {},
        ...[row.id, row.type, row.split ?? '—', row.model, row.variant,
          row.exact ? 'sì' : 'no', `${row.commonTokens}/32`, String(row.timeMs)].map(
          (value) => ui.el('td', { text: value })
        )
      )
    );
  }
  table.append(body);
  const summaryList = document.getElementById('batch-summary');
  summaryList.textContent = '';
  for (const group of summary.groups) {
    const percent = Math.round((group.exact / group.total) * 100);
    summaryList.append(
      ui.el('li', {
        text: `${group.split} su ${group.model}: esatte ${group.exact}/${group.total} (${percent} %)`,
      })
    );
  }
  summaryList.append(
    ui.el('li', {
      text: `controlli: corrispondenze esatte ${summary.controlsExact} su ${summary.controlRuns}`,
    })
  );
  summaryList.append(
    ui.el('li', {
      text: `tempo di generazione: media ${summary.averageMs} ms, massimo ${summary.maxMs} ms`,
    })
  );
  summaryList.append(
    ui.el('li', {
      text: `variante ${meta.variant} · Transformers.js ${meta.transformersVersion} · ` +
        `core logici ${meta.hardwareConcurrency} · ${meta.userAgent}`,
    })
  );
  document.getElementById('batch-empty-note').hidden = true;
  document.getElementById('batch-result').hidden = false;
}

async function runBatch() {
  if (mergedPrefixes.length === 0) {
    setBatchProgress('Carica prima un file di prefissi (o i controlli).');
    return;
  }
  const bothModels = document.getElementById('batch-both').checked;
  const runs = batch.planRuns(mergedPrefixes, { bothModels });
  setBatchControls(true);
  batchAbort = false;
  const variant = currentVariant();
  const instances = {};
  for (const modelInfo of models.MODELS) {
    if (!runs.some((run) => run.modelKey === modelInfo.key)) {
      continue;
    }
    const instance = await ensureModelForBatch(modelInfo);
    if (!instance) {
      setBatchProgress(
        `Impossibile caricare ${modelInfo.label}: esecuzione annullata.`
      );
      setBatchControls(false);
      return;
    }
    instances[modelInfo.key] = instance;
  }
  const results = [];
  for (let index = 0; index < runs.length; index += 1) {
    if (batchAbort) {
      setBatchProgress(`Interrotto: eseguite ${results.length} generazioni su ${runs.length}.`);
      break;
    }
    const { entry, modelKey } = runs[index];
    setBatchProgress(
      `Voce ${index + 1} di ${runs.length} — ${batch.modelLabel(modelKey)}`
    );
    const start = performance.now();
    let generatedIds;
    try {
      generatedIds = await models.generateFromIds(instances[modelKey], entry.prefix_ids);
    } catch (error) {
      setBatchProgress(`Generazione non riuscita per ${entry.id}: ${error.message}`);
      setBatchControls(false);
      return;
    }
    const timeMs = Math.round(performance.now() - start);
    results.push({
      id: entry.id,
      type: entry.type,
      split: entry.split,
      model: batch.modelLabel(modelKey),
      variant,
      exact: exactMatch(entry.expected_ids, generatedIds),
      commonTokens: commonPrefixLength(entry.expected_ids, generatedIds),
      timeMs,
    });
  }
  const summary = batch.summarize(results);
  const meta = {
    variant,
    transformersVersion: models.TRANSFORMERS_VERSION,
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
  };
  lastBatchOutput = { results, summary, meta };
  renderBatchResults(results, summary, meta);
  if (!batchAbort) {
    setBatchProgress(`Completato: ${results.length} generazioni.`);
  }
  setBatchControls(false);
}

async function copyBatchText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    const label = button.textContent;
    button.textContent = 'Copiato';
    setTimeout(() => {
      button.textContent = label;
    }, 2000);
  } catch (error) {
    setBatchProgress('Copia non riuscita: gli appunti non sono disponibili.');
  }
}


let logDrawerReturnFocus = null;

function focusablesInDrawer() {
  return Array.from(
    document.querySelectorAll('#drawer button, #drawer input, #drawer a[href]')
  ).filter((node) => !node.disabled && node.offsetParent !== null);
}

function openLogDrawer() {
  if (!advancedMode) {
    return;
  }
  logDrawerReturnFocus = document.getElementById('open-log');
  document.getElementById('drawer').hidden = false;
  document.getElementById('scrim').hidden = false;
  document.body.classList.add('drawer-open');
  renderLogTable();
  document.getElementById('close-log').focus();
}

function closeLogDrawer() {
  document.getElementById('drawer').hidden = true;
  document.getElementById('scrim').hidden = true;
  document.body.classList.remove('drawer-open');
  if (logDrawerReturnFocus) {
    logDrawerReturnFocus.focus();
    logDrawerReturnFocus = null;
  }
}

function setDrawerTab(tab) {
  for (const button of document.querySelectorAll('.drawer-tab')) {
    button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
  }
  document.getElementById('drawer-log').hidden = tab !== 'log';
  document.getElementById('drawer-batch').hidden = tab !== 'batch';
  document.getElementById('drawer-tools').hidden = tab !== 'tools';
}

function setupLogDrawer() {
  document.getElementById('open-log').addEventListener('click', openLogDrawer);
  document.getElementById('close-log').addEventListener('click', closeLogDrawer);
  document.getElementById('scrim').addEventListener('click', closeLogDrawer);
  window.addEventListener('keydown', (event) => {
    if (document.getElementById('drawer').hidden) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeLogDrawer();
    }
    if (event.key === 'Tab') {
      const focusables = focusablesInDrawer();
      if (focusables.length === 0) {
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  for (const button of document.querySelectorAll('.drawer-tab')) {
    button.addEventListener('click', () => setDrawerTab(button.dataset.tab));
  }
}

function recordAttempt(attempt) {
  experimentLog.addAttempt(attempts, attempt);
  document.getElementById('log-count').textContent =
    attempts.length === 1
      ? 'Registrato 1 tentativo.'
      : `Registrati ${attempts.length} tentativi.`;
  document.getElementById('log-badge').textContent = String(attempts.length);
  document.getElementById('log-csv').disabled = false;
  document.getElementById('log-copy-tsv').disabled = false;
  renderLogTable();
}

function formatTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function renderLogTable() {
  const table = document.getElementById('log-table');
  table.textContent = '';
  const header = ui.el('tr', {},
    ui.el('th', { text: 'Ora' }),
    ui.el('th', { text: 'Mod.' }),
    ui.el('th', { text: 'Prefisso' }),
    ui.el('th', { text: 'Modello' }),
    ui.el('th', { text: 'Var.' }),
    ui.el('th', { class: 'r', text: 'Esatta' }),
    ui.el('th', { class: 'r', text: 'Iniz.' }),
    ui.el('th', { class: 'r', text: 'Pos.' })
  );
  table.append(ui.el('thead', {}, header));
  const body = ui.el('tbody');
  for (const attempt of attempts.slice().reverse()) {
    body.append(ui.el('tr', {},
      ui.el('td', { class: 'num', text: formatTime(attempt.time) }),
      ui.el('td', { text: attempt.mode }),
      ui.el('td', { class: 'mono', text: attempt.id || 'testo libero' }),
      ui.el('td', { text: attempt.model }),
      ui.el('td', { text: attempt.variant }),
      ui.el('td', {
        class: 'r',
        text: attempt.exactMatch === null ? '—' : attempt.exactMatch ? 'sì' : 'no',
      }),
      ui.el('td', { class: 'r', text: attempt.commonTokens === null ? '—' : String(attempt.commonTokens) }),
      ui.el('td', { class: 'r', text: attempt.positionalTokens === null ? '—' : String(attempt.positionalTokens) })
    ));
  }
  table.append(body);
}

function includeLogTexts() {
  return document.getElementById('log-texts').checked;
}

function exportCsv() {
  const csv = experimentLog.toCSV(attempts, { includeTexts: includeLogTexts() });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'registro.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function copyLogTsv() {
  const tsv = experimentLog.toTSV(attempts, { includeTexts: includeLogTexts() });
  const status = document.getElementById('log-count');
  const countText = status.textContent;
  try {
    await navigator.clipboard.writeText(tsv);
    status.textContent = 'Tabella TSV copiata: incollala nel foglio.';
  } catch (error) {
    status.textContent = 'Copia non riuscita: gli appunti non sono disponibili.';
  }
  setTimeout(() => {
    status.textContent = countText;
  }, 3000);
}

function init() {
  const cardsContainer = document.getElementById('model-cards');
  for (const modelInfo of models.MODELS) {
    const card = ui.createModelCard({
      key: modelInfo.key,
      label: modelInfo.label,
      onLoad: () => loadOne(modelInfo),
    });
    cards.set(modelInfo.key, card);
    cardsContainer.append(card.root);
    setModelState(modelInfo.key, 'idle', { message: 'non ancora caricato' });
    chipFor(modelInfo.key).addEventListener('click', () => loadOne(modelInfo));
  }
  for (const button of variantButtons()) {
    button.addEventListener('click', () => {
      if (!button.disabled && button.dataset.variant !== currentVariant()) {
        setVariant(button.dataset.variant);
      }
    });
  }
  document.getElementById('load-both').addEventListener('click', loadAll);

  document.getElementById('prefix-file').addEventListener('change', (event) => {
    readPrefixesFile(event.target.files[0]);
  });
  const dropOverlay = document.getElementById('drop-overlay');
  window.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropOverlay.hidden = false;
  });
  window.addEventListener('dragleave', (event) => {
    if (event.relatedTarget === null) {
      dropOverlay.hidden = true;
    }
  });
  window.addEventListener('drop', (event) => {
    event.preventDefault();
    dropOverlay.hidden = true;
    readPrefixesFile(event.dataTransfer.files[0]);
  });
  document.getElementById('prefix-list').addEventListener('keydown', handlePrefixListKeys);
  advancedMode = ui.advancedModeEnabled(window.location.search);
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.altKey && event.code === 'KeyA') {
      event.preventDefault();
      setAdvancedMode(!advancedMode);
      return;
    }
    const typing = event.target instanceof HTMLElement && (
      event.target.tagName === 'INPUT'
      || event.target.tagName === 'TEXTAREA'
      || event.target.tagName === 'SELECT'
      || event.target.isContentEditable
    );
    if (!event.ctrlKey && !event.altKey && !event.metaKey && ['1', '2', '3'].includes(event.key) && !typing) {
      const map = { 1: 'a', 2: 'b', 3: 'c' };
      setView(map[event.key]);
      return;
    }
    if (event.ctrlKey && event.key === 'Enter') {
      const view = document.getElementById('app').dataset.view;
      const map = { a: 'a-generate', b: bState === 'confronto' ? 'b-compare' : 'b-generate', c: 'c-run' };
      const button = document.getElementById(map[view]);
      if (button && !button.disabled) {
        button.click();
      }
    }
  });
  setupLogDrawer();
  setupTour();
  setTrainerToolsVisibility();
  renderPrefixFileStatus();
  document.getElementById('b-model').addEventListener('change', updateGenerateButton);
  document.getElementById('b-generate').addEventListener('click', generateModeB);
  for (const advancedSwitch of document.querySelectorAll('.adv-switch')) {
    advancedSwitch.addEventListener('click', () => {
      setAdvancedMode(!advancedMode);
    });
  }

  setupResponsiveLayout();
  setupGridDrag();
  for (const button of document.querySelectorAll('button[data-view]')) {
    button.addEventListener('click', () => setView(button.dataset.view));
  }
  window.addEventListener('popstate', () => {
    const hash = window.location.hash;
    const view = views.viewFromHash(hash);
    if (view !== null) {
      setView(view, false);
    }
    const state = views.bStateFromHash(hash);
    if (state !== null && state !== bState) {
      setBState(state, false);
    }
  });
  document.getElementById('pick-prefix-file').addEventListener('click', () => {
    document.getElementById('prefix-file').click();
  });
  document.getElementById('a-model').addEventListener('change', updateModeAButton);
  renderSuggestions();
  document.getElementById('a-text').addEventListener('input', updateModeAButton);
  document.getElementById('a-generate').addEventListener('click', generateModeA);
  document.getElementById('b-compare').addEventListener('click', generateModeC);
  document.getElementById('c-run').addEventListener('click', runModeC);
  document.getElementById('c-table-toggle').addEventListener('click', toggleCTable);
  document.getElementById('c-stop').addEventListener('click', stopModeC);
  document.getElementById('b-state-modello').addEventListener('click', () => setBState('modello'));
  document.getElementById('b-state-confronto').addEventListener('click', () => setBState('confronto'));
  document.querySelector('a[href="#b-confronto"]').addEventListener('click', (event) => {
    event.preventDefault();
    setView('b', true);
    setBState('confronto', false);
    const hash = views.hashForView('b', 'confronto');
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  });
  document.getElementById('log-csv').addEventListener('click', exportCsv);
  document.getElementById('c-class-copy').addEventListener('click', copyClassRow);
  document.getElementById('log-copy-tsv').addEventListener('click', copyLogTsv);
  // D14 (#230): nessun avviso alla chiusura fuori dalla modalita avanzata, e
  // nemmeno quando il registro e vuoto.
  window.addEventListener('beforeunload', (event) => {
    if (advancedMode && attempts.length > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  activeVariant = ui.defaultVariant(window.matchMedia('(max-width: 767px)').matches);
  for (const button of variantButtons()) {
    button.setAttribute('aria-pressed', String(button.dataset.variant === activeVariant));
  }
  document.getElementById('variant-phone-note').hidden =
    activeVariant !== 'q8';

  const initialHash = window.location.hash;
  const initial = views.resolveView(initialHash, loaded.size > 0);
  const initialState = views.bStateFromHash(initialHash) ?? 'modello';
  window.history.replaceState(null, '', views.hashForView(initial, initialState));
  setView(initial, false);
  setBState(initialState, false);
  document.getElementById('batch-run').addEventListener('click', runBatch);
  document.getElementById('batch-stop').addEventListener('click', () => {
    batchAbort = true;
    setBatchProgress('Interruzione alla fine della generazione in corso…');
  });
  document.getElementById('batch-copy-md').addEventListener('click', (event) => {
    copyBatchText(
      batch.toMarkdown(lastBatchOutput.results, lastBatchOutput.summary, lastBatchOutput.meta),
      event.target
    );
  });
  document.getElementById('batch-copy-tsv').addEventListener('click', (event) => {
    copyBatchText(batch.toTSV(lastBatchOutput.results), event.target);
  });
  refreshModelSelect();

  const debugOutput = document.getElementById('debug-output');
  document.getElementById('debug-generate').addEventListener('click', () => {
    runDebugGeneration(debugOutput);
  });

  loadPrefixNotes();
  loadControls().then(rebuildPrefixList);
  loadPublicPrefixes().then(() => {
    rebuildPrefixList();
    renderPrefixFileStatus();
  });
}

init();
