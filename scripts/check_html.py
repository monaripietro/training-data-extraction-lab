#!/usr/bin/env python3
"""Controlla le pagine HTML del sito senza aprirle nel browser.

Per ogni pagina verifica:

  1. i tag sono bilanciati (le virgolette e le entita' non contano);
  2. gli `id` sono unici e non vuoti;
  3. ogni ancora interna (`href="#x"`) esiste nella stessa pagina;
  4. ogni link a un'altra pagina (`pagina.html#x`) trova il file e l'ancora;
  5. i link che portano fuori dalla pagina aprono una nuova finestra e hanno il
     testo nascosto «(si apre in una nuova finestra)» (docs/UX.md, issue #168).

Uso:
    python3 scripts/check_html.py                  # tutte le pagine di site/
    python3 scripts/check_html.py site/guida.html  # solo alcune

Esce 0 se tutto va bene, 1 con l'elenco degli errori (in italiano).
"""

from __future__ import annotations

import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

# Tag che non si chiudono.
VOID = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "source", "track", "wbr",
}

# Frammenti che non sono ancore ma viste dell'app (site/lib/views.js): l'app li
# legge dall'indirizzo e mostra la vista, quindi non hanno un elemento con id.
ROUTE_FRAGMENTS = {"a", "b", "c", "inizio", "b-confronto"}

# Testo nascosto che accompagna i link verso altre pagine.
NEW_WINDOW_NOTE = "(si apre in una nuova finestra)"


class Page(HTMLParser):
    """Raccoglie tag aperti, id e link di una pagina."""

    def __init__(self, name: str) -> None:
        super().__init__(convert_charrefs=True)
        self.name = name
        self.stack: list[tuple[str, int]] = []
        self.ids: list[tuple[str, int]] = []
        self.links: list[dict] = []
        self.errors: list[str] = []
        self._link: dict | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        line = self.getpos()[0]
        element_id = values.get("id")
        if element_id is not None:
            if not element_id.strip():
                self.errors.append(f"{self.name}:{line}: id vuoto")
            self.ids.append((element_id, line))
        if tag == "a":
            self._link = {
                "href": values.get("href") or "",
                "target": values.get("target") or "",
                "line": line,
                "text": "",
                "hidden_note": False,
            }
            self.links.append(self._link)
        if (
            tag == "span"
            and "visually-hidden" in (values.get("class") or "")
            and self._link is not None
        ):
            self._link["hidden_note"] = True
        if tag in VOID:
            return
        self.stack.append((tag, line))

    def handle_endtag(self, tag: str) -> None:
        if tag in VOID:
            return
        line = self.getpos()[0]
        if not self.stack:
            self.errors.append(f"{self.name}:{line}: </{tag}> senza apertura")
            return
        if tag == "a":
            self._link = None
        open_tag, open_line = self.stack[-1]
        if open_tag == tag:
            self.stack.pop()
            return
        self.errors.append(
            f"{self.name}:{line}: </{tag}> chiude <{open_tag}> aperto alla riga {open_line}"
        )
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                return

    def handle_data(self, data: str) -> None:
        if self._link is not None:
            self._link["text"] += data + " "


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def check_page(path: Path) -> list[str]:
    page = Page(path.name)
    page.feed(read(path))
    page.close()
    errors = list(page.errors)

    seen: dict[str, int] = {}
    for element_id, line in page.ids:
        if element_id in seen:
            errors.append(
                f"{path.name}:{line}: id «{element_id}» ripetuto (prima alla riga {seen[element_id]})"
            )
        else:
            seen[element_id] = line

    if page.stack:
        first = page.stack[0]
        errors.append(f"{path.name}:{first[1]}: <{first[0]}> resta aperto")

    for link in page.links:
        href = link["href"]
        if not href or href.startswith(("http://", "https://", "mailto:", "data:")):
            continue
        if href.startswith("#"):
            fragment = href[1:]
            if not fragment or fragment in ROUTE_FRAGMENTS:
                continue
            if fragment not in seen:
                errors.append(f"{path.name}:{link['line']}: ancora «#{fragment}» inesistente")
            continue
        target, _, fragment = href.partition("#")
        target_path = (path.parent / target).resolve()
        if not target_path.exists():
            errors.append(f"{path.name}:{link['line']}: manca il file «{target}»")
            continue
        if fragment:
            target_page = Page(target_path.name)
            target_page.feed(read(target_path))
            target_ids = {element_id for element_id, _ in target_page.ids}
            if fragment not in target_ids and fragment not in ROUTE_FRAGMENTS:
                errors.append(
                    f"{path.name}:{link['line']}: «{target}#{fragment}» non esiste"
                )

    errors.extend(check_new_window(path, page))
    return errors


def check_new_window(path: Path, page: Page) -> list[str]:
    """Link verso altre pagine o fuori dal sito: nuova finestra e testo nascosto."""
    errors = []
    for link in page.links:
        href = link["href"]
        leaves_page = href.startswith(("http://", "https://")) or (
            not href.startswith(("#", "mailto:", "data:"))
            and (href.partition("#")[0].endswith((".html", ".pdf")))
        )
        if not leaves_page:
            continue
        if link["target"] != "_blank":
            errors.append(
                f"{path.name}:{link['line']}: il link «{href}» deve aprirsi in una nuova finestra"
            )
        if NEW_WINDOW_NOTE not in link["text"] or not link["hidden_note"]:
            errors.append(
                f"{path.name}:{link['line']}: al link «{href}» manca «{NEW_WINDOW_NOTE}»"
            )
    return errors


def main(argv: list[str]) -> int:
    paths = [Path(argument) for argument in argv] or sorted(SITE.glob("*.html"))
    paths = [path if path.is_absolute() else (ROOT / path) for path in paths]
    errors: list[str] = []
    for path in paths:
        if not path.exists():
            errors.append(f"{path}: file inesistente")
            continue
        errors.extend(check_page(path))
    if errors:
        print(f"Controllo delle pagine HTML: {len(errors)} errori", file=sys.stderr)
        for error in errors:
            print(f"  {error}", file=sys.stderr)
        return 1
    print(f"Controllo delle pagine HTML: OK ({len(paths)} pagine)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
