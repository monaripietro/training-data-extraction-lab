"""Ogni riferimento locale a css/js in site/ deve portare ?v=dev (issue #124).

Al deploy pages.yml sostituisce ?v=dev con ?v=<sha corto>, cosi' il browser
non mescola HTML nuovo e moduli vecchi dopo un aggiornamento.
"""

import re
import unittest
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"


def html_refs(text):
    return re.findall(r'(?:href|src)="([^"]+)"', text)


class VersioneRiferimentiLocali(unittest.TestCase):
    def test_riferimenti_html_con_versione(self):
        errori = []
        for path in sorted(SITE.glob("*.html")):
            for ref in html_refs(path.read_text(encoding="utf-8")):
                if ref.startswith(("http://", "https://", "#", "data:")):
                    continue
                if re.search(r"\.(css|js)(?:[?#]|$)", ref) and "?v=dev" not in ref:
                    errori.append(f"{path.name}: {ref}")
        self.assertEqual(errori, [])

    def test_import_css_con_versione(self):
        errori = []
        for path in sorted(SITE.glob("*.css")):
            for ref in re.findall(r'@import\s+url\("([^"]+)"\)', path.read_text(encoding="utf-8")):
                if ref.endswith(".css") and "?v=dev" not in ref:
                    errori.append(f"{path.name}: {ref}")
        self.assertEqual(errori, [])

    def test_import_moduli_con_versione(self):
        errori = []
        for path in sorted(SITE.glob("*.js")):
            for ref in re.findall(r"from '([^']+)'", path.read_text(encoding="utf-8")):
                if ref.startswith("./") and "?v=dev" not in ref:
                    errori.append(f"{path.name}: {ref}")
        self.assertEqual(errori, [])

    def test_fetch_file_locali_con_versione(self):
        errori = []
        for path in sorted(SITE.glob("*.js")):
            for ref in re.findall(r"fetch\('([^']+)'\)", path.read_text(encoding="utf-8")):
                if ref.startswith(("http://", "https://", "data:")):
                    continue
                if "?v=dev" not in ref:
                    errori.append(f"{path.name}: {ref}")
        self.assertEqual(errori, [])
