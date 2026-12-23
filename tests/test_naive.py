import unittest

from playwright.sync_api import sync_playwright

from browseye.engine import ROOT, read, run
from browseye.trace import Trace


class NaiveTests(unittest.TestCase):
    def test_remote(self):
        plan = read(ROOT / "examples/naive/form.yaml")
        data = read(ROOT / "examples/data.yaml")
        cases = {
            "normal": "SUCCESS",
            "first": "SUCCESS",
            "duplicate": "UNRECOGNIZED",
            "empty": "EMPTY_RESULT",
            "retry": "SUCCESS",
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
                    print("Naive UI", case, result, flush=True)
                    self.assertEqual(result, expected, trace.events[-4:])
                    keys = [e["key"] for e in trace.events if e["event"] == "key"]
                    if case in ("empty", "duplicate"):
                        self.assertNotIn("Enter", keys)
                    if case == "first":
                        self.assertEqual(keys.count("ArrowDown"), 1)
                    if case == "retry":
                        self.assertEqual(
                            sum(e["event"] == "input" for e in trace.events), 2
                        )
                    if case == "normal":
                        self.assertEqual(
                            [
                                e["active"]
                                for e in trace.events
                                if e.get("active") is not None
                            ],
                            [0, 1, 2, 2],
                        )
