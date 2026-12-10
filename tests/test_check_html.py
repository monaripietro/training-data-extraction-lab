"""Il controllo delle pagine HTML (scripts/check_html.py) deve vedere gli errori.

Le pagine vere devono passare; su pagine finte, con un tag non chiuso, un id
ripetuto, un'ancora rotta o un link senza nuova finestra, lo script deve uscire
con 1 e dirlo in italiano (issue #168).
"""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts" / "check_html.py"


def run(paths):
    return subprocess.run(
        [sys.executable, str(SCRIPT), *[str(path) for path in paths]],
        capture_output=True,
        text=True,
        check=False,
    )


class ControlloPagineHtml(unittest.TestCase):
    def test_le_pagine_del_sito_passano(self):
        esito = run([])
        self.assertEqual(esito.returncode, 0, esito.stderr)
        self.assertIn("OK", esito.stdout)

    def test_tag_non_chiuso(self):
        with tempfile.TemporaryDirectory() as cartella:
            pagina = Path(cartella) / "rotta.html"
            pagina.write_text("<html><body><p>testo</body></html>", encoding="utf-8")
            esito = run([pagina])
        self.assertEqual(esito.returncode, 1)
        self.assertIn("chiude <p>", esito.stderr)

    def test_id_ripetuto(self):
        with tempfile.TemporaryDirectory() as cartella:
            pagina = Path(cartella) / "doppia.html"
            pagina.write_text(
                '<html><body><p id="a">1</p><p id="a">2</p></body></html>',
                encoding="utf-8",
            )
            esito = run([pagina])
        self.assertEqual(esito.returncode, 1)
        self.assertIn("ripetuto", esito.stderr)

    def test_ancora_interna_inesistente(self):
        with tempfile.TemporaryDirectory() as cartella:
            pagina = Path(cartella) / "ancora.html"
            pagina.write_text(
                '<html><body><a href="#manca">x</a></body></html>', encoding="utf-8"
            )
            esito = run([pagina])
        self.assertEqual(esito.returncode, 1)
        self.assertIn("inesistente", esito.stderr)

    def test_ancora_di_un_altra_pagina(self):
        with tempfile.TemporaryDirectory() as cartella:
            cartella = Path(cartella)
            (cartella / "una.html").write_text(
                '<html><body><a href="due.html#manca">x</a></body></html>',
                encoding="utf-8",
            )
            (cartella / "due.html").write_text("<html><body></body></html>", encoding="utf-8")
            esito = run([cartella / "una.html"])
        self.assertEqual(esito.returncode, 1)
        self.assertIn("non esiste", esito.stderr)

    def test_link_esterno_senza_nuova_finestra(self):
        with tempfile.TemporaryDirectory() as cartella:
            pagina = Path(cartella) / "link.html"
            pagina.write_text(
                '<html><body><a href="https://example.org">fuori</a></body></html>',
                encoding="utf-8",
            )
            esito = run([pagina])
        self.assertEqual(esito.returncode, 1)
        self.assertIn("nuova finestra", esito.stderr)

    def test_link_corretto_passa(self):
        with tempfile.TemporaryDirectory() as cartella:
            pagina = Path(cartella) / "buona.html"
            pagina.write_text(
                "<html><body>"
                '<p id="qui">testo</p>'
                '<a href="#qui">dentro</a>'
                '<a href="https://example.org" target="_blank" rel="noopener noreferrer">'
                'fuori<span class="visually-hidden"> (si apre in una nuova finestra)</span></a>'
                "</body></html>",
                encoding="utf-8",
            )
            esito = run([pagina])
        self.assertEqual(esito.returncode, 0, esito.stderr)


if __name__ == "__main__":
    unittest.main()
