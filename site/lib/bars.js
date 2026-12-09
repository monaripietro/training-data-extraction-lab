// Altezze delle barre della modalita C (issue #211), sulla scala comune
// dell'issue #228: `logNllPosition` di `nllScale.js`, cioe il logaritmo della
// NLL normalizzato tra minimo e massimo di tutti i valori letti, dei due modelli
// insieme. La striscia e il riquadro del dettaglio usano lo stesso intervallo,
// quindi la barra di un quadratino e la barra del suo dettaglio hanno la stessa
// lunghezza in percentuale.
//
// Modulo puro, niente DOM.

import { logNllPosition, logNllRange } from './nllScale.js';

// Intervallo comune ai due modelli.
export function barRange(original, deduped) {
  return logNllRange(original, deduped);
}

// Lunghezza della barra in percentuale, 0..100. `null` quando il valore manca.
export function barPercent(value, range) {
  const position = logNllPosition(value, range);
  return position === null ? null : position * 100;
}

export function barHeights(original, deduped) {
  if (!Array.isArray(original) || !Array.isArray(deduped)) {
    throw new Error('servono i due elenchi di valori');
  }
  const range = barRange(original, deduped);
  return {
    original: original.map((value) => barPercent(value, range)),
    deduped: deduped.map((value) => barPercent(value, range)),
  };
}
