// Altezze proporzionali delle barre della modalit\u00e0 C (issue #211).
// Modulo puro, niente DOM. Il valore \u00e8 la log-perplessit\u00e0 (NLL medio) letta
// dal modello: pi\u00f9 \u00e8 alta, pi\u00f9 il testo lo ha sorpreso.
//
// La scala \u00e8 **comune ai due modelli** (revisione del 5/12): altezza =
// (valore - min) / (max - min), con min e max su tutti i valori letti, dei due
// modelli insieme. Cos\u00ec la barra blu e quella arancione dello stesso
// quadratino si possono confrontare, che \u00e8 quello che spiega il passo 2.

export function barRange(original, deduped) {
  const values = [...(original ?? []), ...(deduped ?? [])].filter(
    (value) => typeof value === 'number' && Number.isFinite(value)
  );
  if (values.length === 0) {
    return null;
  }
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function barHeight(value, range) {
  if (!range || typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const { min, max } = range;
  if (max === min) {
    return 50;
  }
  return ((value - min) / (max - min)) * 100;
}

export function barHeights(original, deduped) {
  if (!Array.isArray(original) || !Array.isArray(deduped)) {
    throw new Error('servono i due elenchi di valori');
  }
  const range = barRange(original, deduped);
  return {
    original: original.map((value) => barHeight(value, range)),
    deduped: deduped.map((value) => barHeight(value, range)),
  };
}
