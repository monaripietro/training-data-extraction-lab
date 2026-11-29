// Collega il filtro dei livelli (lib/guide.js) al DOM di guida.html.
// Nessuna richiesta di rete: il livello vive in ?livello=N, l'hash solo per le ancore.

import {
  SHOW_ALL,
  defaultLevel,
  describeLevel,
  filterForTarget,
  legacyLevelFromHash,
  levelFromSearch,
  searchForLevel,
  sectionIsVisible,
  tocScrollTop,
} from './lib/guide.js?v=dev';

const sections = Array.from(document.querySelectorAll('.guida-section'));
const segButtons = Array.from(document.querySelectorAll('#level-seg button'));
const status = document.getElementById('level-status');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function sectionLevel(section) {
  if (section.classList.contains('guida-common')) return null;
  return Number(section.dataset.level);
}

function sectionTitle(section) {
  const title = section.querySelector('.g-title');
  return title ? title.textContent.replace(/^Livello \d\s*/, '').replace(/^Tutti i livelli\s*/, '').trim() : '';
}

function applyLevel(level) {
  for (const section of sections) {
    const own = sectionLevel(section);
    section.hidden = own !== null && !sectionIsVisible(own, level);
  }
  for (const button of segButtons) {
    const value = button.dataset.level === SHOW_ALL
      ? SHOW_ALL
      : Number(button.dataset.level);
    button.setAttribute('aria-pressed', String(value === level));
  }
  status.textContent = describeLevel(level);
}

function writeSearch(level) {
  const search = searchForLevel(level);
  const url = window.location.pathname + search + window.location.hash;
  window.history.replaceState(null, '', url);
}

function currentLevel() {
  const fromSearch = levelFromSearch(window.location.search);
  return fromSearch === null ? defaultLevel() : fromSearch;
}

function setLevel(level) {
  applyLevel(level);
  writeSearch(level);
}

function flash(section) {
  if (reducedMotion.matches) {
    return;
  }
  section.classList.remove('g-flash');
  void section.offsetWidth;
  section.classList.add('g-flash');
}

function openAnchor(id, announceNotice) {
  const target = document.getElementById(id);
  if (!target) {
    return;
  }
  const section = target.closest('.guida-section');
  if (!section) {
    return;
  }
  const own = sectionLevel(section);
  const level = currentLevel();
  const next = filterForTarget(own, level);
  if (next !== level) {
    applyLevel(next);
    writeSearch(next);
    if (announceNotice) {
      status.textContent = `Mostro tutti i livelli per aprire \u00ab${sectionTitle(section)}\u00bb.`;
    }
  }
  flash(section);
}

for (const button of segButtons) {
  button.addEventListener('click', () => {
    const value = button.dataset.level === SHOW_ALL
      ? SHOW_ALL
      : Number(button.dataset.level);
    setLevel(value);
  });
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) {
    return;
  }
  if (tocPanel.contains(link)) {
    setTocPanel(false);
  }
  const id = decodeURIComponent(link.getAttribute('href').slice(1));
  if (!id) {
    return;
  }
  const target = document.getElementById(id);
  const section = target && target.closest('.guida-section');
  if (!section || !section.hidden) {
    if (section) {
      flash(section);
    }
    return;
  }
  event.preventDefault();
  openAnchor(id, true);
  target.scrollIntoView({
    behavior: reducedMotion.matches ? 'auto' : 'smooth',
    block: 'start',
  });
  window.history.pushState(null, '', `#${id}`);
});

window.addEventListener('hashchange', () => {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (id) {
    openAnchor(id, false);
  }
});

const legacy = legacyLevelFromHash(window.location.hash);
if (legacy !== null) {
  window.history.replaceState(null, '', window.location.pathname + searchForLevel(legacy));
}

applyLevel(currentLevel());

if (window.location.hash) {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (id && document.getElementById(id)) {
    openAnchor(id, false);
  }
}

const tocLinks = new Map(
  Array.from(document.querySelectorAll('.g-toc a[href^="#"]'))
    .map((link) => [link.getAttribute('href').slice(1), link])
);

function setCurrentSection(id) {
  for (const link of tocLinks.values()) {
    if (link.getAttribute('href') === `#${id}`) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

const toc = document.querySelector('.g-toc');

function keepCurrentLinkVisible(link) {
  if (!toc || !link) {
    return;
  }
  const next = tocScrollTop(
    {
      scrollTop: toc.scrollTop,
      clientHeight: toc.clientHeight,
      scrollHeight: toc.scrollHeight,
      overflowY: getComputedStyle(toc).overflowY,
    },
    link.getBoundingClientRect().top - toc.getBoundingClientRect().top + toc.scrollTop,
    link.offsetHeight
  );
  if (next !== null) {
    toc.scrollTop = next;
  }
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      setCurrentSection(entry.target.id);
      keepCurrentLinkVisible(tocLinks.get(entry.target.id));
    }
  }
}, { rootMargin: '-72px 0px -70% 0px', threshold: 0 });

for (const section of sections) {
  observer.observe(section);
}

/* ---------- Pannello Sommario su schermi stretti ---------- */

const tocToggle = document.getElementById('g-toc-toggle');
const tocScrim = document.getElementById('g-scrim');
const tocPanel = document.getElementById('g-index');

function setTocPanel(open) {
  tocToggle.setAttribute('aria-expanded', String(open));
  tocPanel.classList.toggle('is-open', open);
  tocScrim.hidden = !open;
}

function closeTocPanel() {
  if (tocToggle.getAttribute('aria-expanded') === 'true') {
    setTocPanel(false);
    tocToggle.focus();
  }
}

tocToggle.addEventListener('click', () => {
  setTocPanel(tocToggle.getAttribute('aria-expanded') !== 'true');
});

tocScrim.addEventListener('click', () => setTocPanel(false));

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeTocPanel();
  }
});
