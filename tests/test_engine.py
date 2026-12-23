import unittest

from jsonschema import ValidationError
from playwright.sync_api import sync_playwright

from browseye.engine import ROOT, compile_plan, read, run
from browseye.trace import Trace


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.plan = read(ROOT / "examples/form.yaml")
        self.data = read(ROOT / "examples/data.yaml")

    def test_contract(self):
        self.plan["finish"]["submit"] = True
        with self.assertRaises(ValidationError):
            compile_plan(self.plan, self.data)
        self.plan["finish"]["submit"] = False
        self.plan["fields"][0]["x"] = 10
        with self.assertRaises(ValidationError):
            compile_plan(self.plan, self.data)

    def test_visual(self):
        cases = {
            "normal": "SUCCESS",
            "dark": "SUCCESS",
            "similar": "NOT_FOUND",
            "duplicate": "UNRECOGNIZED",
            "first": "SUCCESS",
            "slow": "SUCCESS",
            "retry": "SUCCESS",
            "empty": "EMPTY_RESULT",
            "missing": "NOT_FOUND",
            "reject": "VALIDATION_FAILED",
            "clear": "VALUE_MISMATCH",
        }
        with sync_playwright() as pw, pw.chromium.launch(channel="chrome") as browser:
            for case, expected in cases.items():
                with self.subTest(case=case):
                    trace = Trace()
                    self.plan["profile"] = "dark" if case == "dark" else "light"
                    result = run(
                        self.plan,
                        self.data,
                        browser=browser,
                        trace=trace,
                        demo_case=case,
                        width=600 if case == "dark" else 960,
                    )
                    print(case, result, flush=True)
                    self.assertEqual(result, expected, trace.events[-4:])
                    keys = [e["key"] for e in trace.events if e["event"] == "key"]
                    if case in ("similar", "duplicate", "empty", "missing"):
                        self.assertNotIn("Enter", keys)
                    if case == "first":
                        self.assertNotIn("ArrowDown", keys)

    def test_chain(self):
        self.plan["initialFocus"] = "员工姓名"
        self.plan["fields"].insert(
            0,
            {
                "id": "name",
                "label": "员工姓名",
                "skill": "TextInput",
                "value": "$employee.name",
                "focus": "verifyCurrent",
            },
        )
        self.plan["fields"][1]["dependsOn"] = ["name"]
        self.plan["finish"]["recheck"].append("name")
        self.data["employee"]["name"] = "张三"
        trace = Trace()
        self.assertEqual(
            run(self.plan, self.data, demo_case="multi", trace=trace),
            "SUCCESS",
            trace.events,
        )
