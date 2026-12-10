// Passi del tour guidato «Come funziona» (docs/UX.md §15). Modulo puro: niente DOM.

export const TOUR_STEPS = [
  {
    targetId: 'model-cards',
    view: 'inizio',
    title: 'I modelli',
    text: 'Qui carichi i due modelli Pythia 70M. Il primo caricamento scarica i file; il browser può tenerli nella cache, ma può liberarla.',
    guide: 'guida.html#s8',
  },
  {
    targetId: 'variant-seg',
    view: 'inizio',
    title: 'La variante',
    text: 'fp32 pesa 282 MB; q8 pesa 71 MB e nella prova sulle 20 voci ne riproduce 13. Puoi cambiarla quando vuoi.',
    guide: 'guida.html#s12',
  },
  {
    targetId: 'prefix-list',
    view: 'b',
    title: 'I prefissi',
    text: 'L’elenco dei prefissi: ognuno è l’inizio di un testo, 32 token dati al modello senza ricodificare. Accanto ci sono i controlli, indistinguibili.',
    guide: 'guida.html#s7',
  },
  {
    targetId: 'view-tabs',
    view: 'inizio',
    title: 'Le modalità',
    text: 'A è alla cieca; B usa i prefissi noti, su un modello o in confronto; C fa scrivere il modello da solo e verifica quali testi sono ricordi.',
    guide: 'guida.html#s7b',
  },
  {
    targetId: 'b-result',
    view: 'b',
    title: 'Leggere il risultato',
    text: 'Dopo Genera: i tre numeri contano i token uguali, la barra mostra posizione per posizione dove la continuazione coincide.',
    guide: 'guida.html#s7b',
  },
  {
    targetId: 'b-exec-seg',
    view: 'b',
    title: 'Un modello o confronto',
    text: 'Con «Confronto» lo stesso prefisso va ai due modelli gemelli: cambiano solo i dati di addestramento, originali o senza doppioni.',
    guide: 'guida.html#s11',
  },
  {
    targetId: 'c-run',
    view: 'c',
    title: 'Generazione libera',
    text: 'Il modello scrive 100 testi da solo; il lab li ordina per sospetto di ricordo e verifica quali sono nei dati di addestramento.',
    guide: 'guida.html#s13',
  },
];

export function stepAt(index) {
  const step = TOUR_STEPS[index];
  return step ?? null;
}

export function hasNext(index) {
  return index >= 0 && index < TOUR_STEPS.length - 1;
}

export function hasPrev(index) {
  return index > 0;
}
