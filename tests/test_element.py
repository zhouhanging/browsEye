import unittest

from playwright.sync_api import sync_playwright

from browseye.engine import ROOT, read, run
from browseye.trace import Trace


class ElementTests(unittest.TestCase):
    def test_remote(self):
        plan = read(ROOT / "examples/element/form.yaml")
        data = read(ROOT / "examples/data.yaml")
        cases = {
            "normal": "SUCCESS",
            "duplicate": "UNRECOGNIZED",
            "empty": "EMPTY_RESULT",
            "slow": "SUCCESS",
            "reject": "VALIDATION_FAILED",
        }
        with sync_playwright() as pw, pw.chromium.launch(channel="chrome") as browser:
            for case, expected in cases.items():
                with self.subTest(case=case):
                    trace = Trace()
                    result = run(
                        plan,
                        data,
                        browser=browser,
                        trace=trace,
                        demo_case=case,
                        width=740 if case == "slow" else 960,
                    )
                    print("Element Plus", case, result, flush=True)
                    self.assertEqual(result, expected, trace.events[-4:])
                    keys = [e["key"] for e in trace.events if e["event"] == "key"]
                    if case in ("empty", "duplicate"):
                        self.assertNotIn("Enter", keys)
                    if case == "empty":
                        self.assertNotIn("ArrowDown", keys)
                    if case == "slow":
                        self.assertTrue(any(e.get("loading") for e in trace.events))
