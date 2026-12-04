#!/usr/bin/env python3
"""Verifica che ogni issue aperta con etichetta `stato:` porti un test misurabile.

Regola (AGENTS.md, docs/PROTOCOLLO.md): ogni issue deve includere il test che
verifica lo sviluppo corretto e il goal raggiunto. Questo script la rende
funzionale: fallisce se un'issue aperta con una etichetta `stato:*` non ha

  1. una sezione di verifica (titolo «Fatto quando» o «Test»...), e
  2. almeno un comando exécutabile in linea (backtick) che produca la misura.

Le issue senza etichetta `stato:` (dashboard, sprint) e le pull request sono
escluse. Uso in CI (variabili GITHUB_TOKEN e GITHUB_REPOSITORY del workflow):
    python3 scripts/check_issue_tests.py
Uso locale senza rete, con issue sintetiche:
    python3 scripts/check_issue_tests.py --from-json fixture.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.request

API = "https://api.github.com"

SECTION_RE = re.compile(r"(?im)^#{1,4}\s*(?:fatto quando|test)\b")
COMMAND_RE = re.compile(
    r"`[^`\n]*(?:node --test|python3 -m unittest|unittest|pytest|"
    r"bash (?:tests/|scripts/)|check_no_pile)[^`\n]*`"
)


def api(path: str, token: str) -> dict | list:
    request = urllib.request.Request(
        f"{API}{path}",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "lab-check-issue-tests",
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read() or b"null")


def fetch_open_issues(repo: str, token: str) -> list[dict]:
    issues, page = [], 1
    while True:
        batch = api(f"/repos/{repo}/issues?state=open&per_page=100&page={page}", token)
        issues += [item for item in batch if "pull_request" not in item]
        if len(batch) < 100:
            break
        page += 1
    return issues


def labels_of(issue: dict) -> set[str]:
    return {label["name"] for label in issue.get("labels", [])}


def has_state_label(issue: dict) -> bool:
    return any(name.startswith("stato:") for name in labels_of(issue))


def measurable_test(issue: dict) -> list[str]:
    """Restituisce i motivi per cui l'issue non ha un test misurabile."""
    body = issue.get("body") or ""
    reasons = []
    if not SECTION_RE.search(body):
        reasons.append("manca una sezione «Fatto quando» o «Test»")
    if not COMMAND_RE.search(body):
        reasons.append("manca un comando eseguibile (backtick) che produca la misura")
    return reasons


def check(issues: list[dict]) -> list[str]:
    errors = []
    for issue in issues:
        if not has_state_label(issue):
            continue
        reasons = measurable_test(issue)
        if reasons:
            errors.append(f"#{issue.get('number')}: " + "; ".join(reasons))
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--from-json", help="legge le issue da un file JSON invece che dall'API")
    args = parser.parse_args(argv)
    if args.from_json:
        with open(args.from_json, encoding="utf-8") as handle:
            issues = json.load(handle)["issues"]
    else:
        token = os.environ["GITHUB_TOKEN"]
        repo = os.environ["GITHUB_REPOSITORY"]
        issues = fetch_open_issues(repo, token)
    errors = check(issues)
    for error in errors:
        print(f"Errore: issue senza test misurabile — {error}", file=sys.stderr)
    if errors:
        return 1
    print(f"OK: {sum(1 for i in issues if has_state_label(i))} issue con stato: hanno tutte un test misurabile.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
