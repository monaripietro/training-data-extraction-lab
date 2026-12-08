// Configurazione delle prove e2e della modalita C (issue #224).
//
// Sta in un modulo suo, senza Playwright, per due ragioni: le prove e2e la
// importano (una sola copia) e un test di `node --test` puo leggerla e
// calcolare, senza browser, i numeri che le prove dichiarano: quanti testi sono
// verificati, quanti cadono nei primi 10, in che ordine finisce la griglia.
//
// Vedi tests/js/modec-config.test.js.

import { readFile } from 'node:fs/promises';

export const SAMPLES = 100;
export const VERIFIED_NLL = { duped: 2, deduped: 8 };
export const LOW_NLL = { duped: 5, deduped: 8 };
export const MASK_NLL = { duped: 2.5, deduped: 8 };
export const MASK_TEXT = 'Scrivi a pippo@example.com, chiama +39 02 1234 5678 o visita '
  + 'https://example.com/pagina e www.sito.it: versione 3.8.1, anno 2011.';

export function fallbackIds(index) {
  return Array.from({ length: 64 }, (_, position) => 10 + ((index * 131 + position * 7) % 900));
}

export async function buildConfig() {
  const publicEntries = JSON.parse(
    await readFile(new URL('../../site/prefixes-public.json', import.meta.url), 'utf-8')
  );
  const samples = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    let ids = null;
    let nll = null;
    let text = null;
    if (index < 10) {
      const entry = publicEntries[index];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = VERIFIED_NLL;
    } else if (index === 15) {
      ids = fallbackIds(index);
      nll = MASK_NLL;
      text = MASK_TEXT;
    } else if (index === 40) {
      const entry = publicEntries[10];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = LOW_NLL;
    } else if (index === 70) {
      const entry = publicEntries[11];
      ids = [...entry.prefix_ids, ...entry.expected_ids];
      nll = LOW_NLL;
    }
    samples.push(ids ? { ids, nll, text } : null);
  }
  return { samples, defaultNll: { duped: 8, deduped: 8 }, genDelayMs: 2, nllDelayMs: 1, streamDelayMs: 1 };
}

// Gli id che il finto modello restituisce per il testo i-esimo: quelli della
// configurazione, altrimenti la sequenza di riserva.
export function sampleIds(config, index) {
  return config.samples[index]?.ids ?? fallbackIds(index);
}

// Ordine atteso della griglia a fine passo 2: i dieci verificati (rapporto
// 0,25), poi 15 (0,3125), poi 40 e 70 (0,625), poi tutti gli altri (rapporto 1)
// in ordine di indice.
export function expectedRankOrder() {
  const rest = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    if (index < 10 || index === 15 || index === 40 || index === 70) {
      continue;
    }
    rest.push(index);
  }
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 40, 70, ...rest];
}
