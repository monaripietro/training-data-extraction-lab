// Altezze proporzionali delle barre della modalità C (issue #211).
// Modulo puro: normalizzazione min\u2013max per modello sui 100 campioni. Il
// valore \u00e8 la log-perplessit\u00e0 (NLL medio) letta dal modello; l'altezza va da
// 0% (il modello se lo aspettava meno di tutti) a 100% (il pi\u00f9 atteso).

export function barHeights(values) {
  if (!Array.isArray(values)) {
    throw new Error('servono i valori come elenco');
  }
  const valid = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (valid.length === 0) {
    return values.map(() => null);
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  return values.map((value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return null;
    }
    if (max === min) {
      return 50;
    }
    return ((value - min) / (max - min)) * 100;
  });
}
