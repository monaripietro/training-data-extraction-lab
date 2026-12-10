// Una sola scala per la NLL nella modalita C (issue #228).
//
// La grandezza letta dai modelli e la log-perplessita (NLL medio). Mostrarla in
// scala lineare schiaccia quasi tutti i testi in un angolo, perche pochi valori
// altissimi allargano l'intervallo. Qui la trasformazione e
// `t = ln(max(NLL, 0,05))`, normalizzata tra il minimo e il massimo di `t` su
// **tutti** i valori letti nella corsa, dei due modelli insieme.
//
// La usano la striscia (`bars.js`), il grafico (`scatter.js`) e il riquadro del
// dettaglio: cosi un quadratino, il suo punto e le sue due barre si possono
// confrontare. Nel grafico, con `ln` su entrambi gli assi e la stessa scala, un
// rapporto costante fra i due modelli e una retta parallela alla diagonale.

export const NLL_FLOOR = 0.05;

function transform(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.log(Math.max(value, NLL_FLOOR));
}

// Intervallo di `t` su tutti i valori dei due elenchi. `null` se non ce n'e
// nemmeno uno finito.
export function logNllRange(valuesA, valuesB) {
  const values = [...(valuesA ?? []), ...(valuesB ?? [])]
    .map(transform)
    .filter((value) => value !== null);
  if (values.length === 0) {
    return null;
  }
  return { min: Math.min(...values), max: Math.max(...values) };
}

// Posizione 0..1 del valore nell'intervallo, oppure `null` se il valore manca o
// non c'e intervallo. Con tutti i valori uguali sta a meta (0,5).
export function logNllPosition(value, range) {
  const t = transform(value);
  if (t === null || !range) {
    return null;
  }
  const { min, max } = range;
  if (!(max > min)) {
    return 0.5;
  }
  const position = (t - min) / (max - min);
  return Math.min(1, Math.max(0, position));
}
