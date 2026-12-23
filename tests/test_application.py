import unittest

from playwright.sync_api import sync_playwright

from browseye.engine import ROOT, compile_plan, read, run
from browseye.trace import Trace


class ApplicationTests(unittest.TestCase):
    def setUp(self):
        self.plan = read(ROOT / "examples/naive/application.yaml")
        self.data = read(ROOT / "examples/data.yaml")

    def test_paths(self):
        for name in ("../application.yaml", "/etc/hosts", "missing.txt"):
            with self.assertRaises(ValueError):
                compile_plan(self.plan, {**self.data, "attachment": name})
        self.plan["url"] = "https://example.org"
        with self.assertRaises(ValueError):
            compile_plan(self.plan, self.data)

    def test_application(self):
        cases = {
            "application": "SUCCESS",
            "popup-cancel": "VALUE_MISMATCH",
            "wrong-return": "VALUE_MISMATCH",
            "upload-reject": "VALIDATION_FAILED",
            "no-receipt": "UNRECOGNIZED",
            "no-chooser": "TIMEOUT",
        }
        with sync_playwright() as pw, pw.chromium.launch(channel="chrome") as browser:
            for case, expected in cases.items():
                with self.subTest(case=case):
                    t = Trace()
                    result = run(
                        self.plan, self.data, browser=browser, trace=t, demo_case=case
                    )
                    print(case, result, flush=True)
                    self.assertEqual(result, expected, t.events[-4:])
                    native = [e["action"] for e in t.events if e["event"] == "native"]
                    expected_actions = ["进入子窗口", "返回父窗口"]
                    if case in ("application", "upload-reject", "no-receipt"):
                        expected_actions.append("已交付附件")
                    self.assertEqual(native, expected_actions)
                    if case in ("popup-cancel", "wrong-return"):
                        self.assertFalse(
                            any(e.get("field") == "contract" for e in t.events)
                        )
                    self.assertEqual(len(browser.contexts), 0)
