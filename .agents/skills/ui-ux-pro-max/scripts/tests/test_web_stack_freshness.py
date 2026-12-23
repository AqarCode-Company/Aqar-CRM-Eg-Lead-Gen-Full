#!/usr/bin/env python3
"""Freshness contracts for the web stacks used by Aqar CRM."""

import csv
import sys
import unittest
from pathlib import Path
from urllib.parse import urlsplit

SCRIPTS_DIR = Path(__file__).resolve().parents[1]
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from core import DATA_DIR, STACK_CONFIG, WEB_STACKS, search_stack  # noqa: E402
from validate_data import STACK_OFFICIAL_HOSTS  # noqa: E402

CURRENT_APPLICABILITY = {
    "react": "react 19.2.x",
    "nextjs": "nextjs 16.2",
    "html-tailwind": "html-tailwind 4.3",
}


def _rows(stack):
    with (DATA_DIR / STACK_CONFIG[stack]["file"]).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


class TestWebStackFreshness(unittest.TestCase):
    def test_only_project_stacks_are_available(self):
        self.assertEqual(set(STACK_CONFIG), set(CURRENT_APPLICABILITY))
        self.assertEqual(WEB_STACKS, set(CURRENT_APPLICABILITY))
        self.assertEqual(
            {path.name for path in (DATA_DIR / "stacks").glob("*.csv")},
            {config["file"].split("/")[-1] for config in STACK_CONFIG.values()},
        )

    def test_web_rows_have_explicit_freshness_metadata(self):
        for stack in WEB_STACKS:
            for row in _rows(stack):
                with self.subTest(stack=stack, row=row["No"]):
                    self.assertIn(row["Status"], {"active", "deprecated"})
                    self.assertTrue(row["Applies To"].startswith(stack))
                    self.assertRegex(row["Verified At"], r"^\d{4}-\d{2}-\d{2}$")
                    self.assertEqual(
                        "legacy" in row["Applies To"].casefold(),
                        row["Status"] == "deprecated",
                    )
                    if row["Status"] == "active":
                        self.assertTrue(row["Applies To"].startswith(CURRENT_APPLICABILITY[stack]))

    def test_high_impact_rows_use_official_sources(self):
        for stack in WEB_STACKS:
            for row in _rows(stack):
                if row["Severity"] not in {"Critical", "High"}:
                    continue
                with self.subTest(stack=stack, row=row["No"]):
                    parsed = urlsplit(row["Docs URL"])
                    self.assertEqual(parsed.scheme, "https")
                    self.assertIn(parsed.hostname, STACK_OFFICIAL_HOSTS[stack])

    def test_explicit_old_major_uses_only_curated_legacy_rows(self):
        for stack, query in {
            "nextjs": "Next.js 15 middleware auth matcher",
            "html-tailwind": "Tailwind 3 JIT content configuration",
        }.items():
            with self.subTest(stack=stack):
                result = search_stack(query, stack)
                self.assertGreater(result["count"], 0)
                self.assertEqual({row["Status"] for row in result["results"]}, {"deprecated"})

    def test_current_queries_return_current_guidance(self):
        for stack, query, expected in [
            ("nextjs", "Next.js 16 request interception proxy", "proxy"),
            ("html-tailwind", "Tailwind 4 CSS-first source detection", "source"),
            ("react", "React Effect Event latest values inside an Effect", "effect event"),
        ]:
            with self.subTest(stack=stack):
                result = search_stack(query, stack, max_results=1)
                self.assertEqual(result["count"], 1)
                self.assertEqual(result["results"][0]["Status"], "active")
                self.assertIn(expected, result["results"][0]["Guideline"].casefold())


if __name__ == "__main__":
    unittest.main()
