// Chiusura ordinata delle prove end-to-end (issue #218).
//
// Le prove aprono un server http sulla sola interfaccia di loopback e un
// Chromium senza interfaccia. Se un controllo fallisce, i due restano aperti e
// il processo non termina: questo modulo li chiude sempre, anche in caso di
// errore, e imposta il codice di uscita (0 verde, 1 rosso).

const resources = [];

export function track(resource) {
  resources.push(resource);
  return resource;
}

async function closeOne(resource) {
  if (typeof resource.closeAllConnections === 'function') {
    resource.closeAllConnections();
  }
  if (typeof resource.close === 'function') {
    await resource.close();
  }
}

async function closeAll() {
  while (resources.length > 0) {
    const resource = resources.pop();
    try {
      await closeOne(resource);
    } catch {
      resource.close?.();
    }
  }
}

export function runMain(main) {
  main().then(
    () => {
      closeAll().then(() => finish(0));
    },
    (error) => {
      console.error(error);
      closeAll().then(() => finish(1));
    }
  );
}

function finish(code) {
  process.exitCode = code;
  setTimeout(() => process.exit(code), 0);
}
