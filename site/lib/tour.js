// Passi del tour guidato «Come funziona» (docs/UX.md §15). Modulo puro: niente DOM.

export const TOUR_STEPS = [
  {
    targetId: 'model-cards',
    view: 'inizio',
    title: 'I modelli',
    text: 'Qui carichi i due modelli Pythia 70M. Il primo caricamento scarica i file; poi restano nella cache del browser.',
    guide: 'guida.html#s8',
  },
  {
    targetId: 'variant-seg',
    view: 'inizio',
    title: 'La variante',
    text: 'fp32 pesa 282 MB ed è fedele; q8 pesa 71 MB ma ricorda un po’ meno. Puoi cambiarla quando vuoi.',
    guide: 'guida.html#s12',
  },
  {
    targetId: 'prefix-list',
    view: 'b',
    title: 'I prefissi',
    text: 'L’elenco degli inizi giusti: 32 token dati al modello, senza ricodificare il testo. Accanto ci sono anche i controlli, indistinguibili.',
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
    text: 'Dopo Genera: le metriche contano i token uguali, la barra mostra posizione per posizione dove la continuazione coincide.',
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
  {
    targetId: 'open-log',
    view: null,
    title: 'Il registro',
    text: 'Ogni tentativo resta in memoria e si può copiare o esportare. Chiudi la pagina e il registro sparisce: niente resta nel browser.',
    guide: 'guida.html#come-si-usa',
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
