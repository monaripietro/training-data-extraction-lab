"""Test per scripts/check_issue_tests.py: la regola «ogni issue ha un test»
deve essere verificabile con dati sintetici, senza rete."""

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from check_issue_tests import check, has_state_label


def issue(number, labels, body):
    return {
        "number": number,
        "labels": [{"name": name} for name in labels],
        "body": body,
    }


OK_BODY = (
    "## Problema\nqualcosa non va.\n\n"
    "## Fatto quando\n- `node --test \"tests/js/*.test.js\"` verde.\n"
)


class CheckIssueTestsTest(unittest.TestCase):
    def test_issue_con_stato_e_test_ok(self):
        errors = check([issue(1, ["stato:da-fare", "chi:vibe"], OK_BODY)])
        self.assertEqual(errors, [])

    def test_issue_senza_stato_ignota(self):
        errors = check([issue(2, ["dashboard"], "senza test, ma non ha stato:")])
        self.assertEqual(errors, [])
        self.assertFalse(has_state_label(issue(2, ["dashboard"], "")))

    def test_issue_con_stato_senza_sezione_test(self):
        errors = check([issue(3, ["stato:da-fare"], "## Problema\nsolo testo.\n")])
        self.assertEqual(len(errors), 1)
        self.assertIn("#3", errors[0])

    def test_issue_con_sezione_ma_senza_comando(self):
        body = "## Fatto quando\n- deve funzionare meglio.\n"
        errors = check([issue(4, ["stato:in-corso"], body)])
        self.assertEqual(len(errors), 1)
        self.assertIn("comando", errors[0])

    def test_issue_con_test_runner_nel_comando(self):
        body = "## Test\n- `python3 -m unittest discover tests` verde.\n"
        self.assertEqual(check([issue(5, ["stato:da-fare"], body)]), [])


if __name__ == "__main__":
    unittest.main()
