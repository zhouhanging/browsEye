from pathlib import Path
from urllib.parse import urlsplit

import jsonschema
import yaml
from playwright.sync_api import Error as BrowserError
from playwright.sync_api import TimeoutError as BrowserTimeout
from playwright.sync_api import sync_playwright

from .kernel import Kernel
from .skills import REGISTRY
from .trace import Trace
from .vision import Vision

ROOT = Path(__file__).resolve().parents[1]


DEMO_ASSETS = {
    "application-demo": ("naive", "naive-ui/dist/index.prod.js"),
    "element-demo": ("element", "element-plus/dist/index.full.min.js"),
    "naive-demo": ("naive", "naive-ui/dist/index.prod.js"),
}
DEMO_URLS = ("demo", *DEMO_ASSETS)


def read(path):
    return yaml.safe_load(Path(path).read_text())


def profile(name, stack=()):
    import re

    if name in stack or not re.fullmatch(r"[a-zA-Z0-9_-]+", name):
        raise ValueError("Invalid profile inheritance")

    p = read(ROOT / "profiles" / f"{name}.yaml")
    return {**profile(p.pop("extends"), (*stack, name)), **p} if "extends" in p else p


def compile_plan(plan, data):
    jsonschema.validate(plan, read(ROOT / "docs/schema.yaml"))

    profile(plan["profile"])
    if plan["url"] not in DEMO_URLS and urlsplit(plan["url"]).scheme not in (
        "http",
        "https",
    ):
        raise ValueError("Unsupported URL")

    def resolve(ref):
        obj = data
        for key in ref[1:].split("."):
            obj = obj[key]
        if (
            not isinstance(obj, str)
            or not obj.strip()
            or len(obj) > 60
            or not obj.isprintable()
        ):
            raise ValueError("Invalid field data")
        return obj

    fields = []
    seen = set()
    for entry in plan["fields"]:
        f = {**plan["defaults"], **entry}
        if f["id"] in seen or set(f.get("dependsOn", [])) - seen:
            raise ValueError("Invalid field dependency or duplicate id")
        seen.add(f["id"])
        f["text"] = resolve(f["value"])
        if (
            f["skill"] in ("FileUpload", "WindowSelect")
            and plan["url"] != "application-demo"
        ):
            raise ValueError(
                "Native actions are currently restricted to the application demo"
            )
        if f["skill"] == "FileUpload":
            folder = ROOT / "examples/naive/attachments"
            file = folder / f["text"]
            if (
                file.name != f["text"]
                or file.is_symlink()
                or not file.is_file()
                or file.resolve().parent != folder.resolve()
            ):
                raise ValueError(
                    "Expected an existing attachment in the demo attachment directory"
                )
            f["attachment"] = file
        f["terms"] = [resolve(ref) for ref in f.get("searchTerms", [f["value"]])]
        fields.append(f)
    if (
        set(plan["finish"]["recheck"]) != seen
        or plan["initialFocus"] != fields[0]["label"]
    ):
        raise ValueError("Check focus or recheck list")
    return fields


def run(plan, data, *, width=960, trace=None, demo_case="", browser=None):
    fields = compile_plan(plan, data)
    p = profile(plan["profile"])
    url = plan["url"]
    if url == "demo":
        url = (
            (ROOT / "examples/demo.html").as_uri()
            + "?case="
            + demo_case
            + ("&dark" if p.get("dark") else "")
        )
    elif url in DEMO_ASSETS:
        example, asset = DEMO_ASSETS[url]
        folder = ROOT / "examples" / example
        if not (folder / "node_modules" / asset).is_file():
            raise ValueError(f"Run npm ci --prefix examples/{example} first")
        url = (
            (
                folder
                / ("application.html" if url == "application-demo" else "index.html")
            ).as_uri()
            + "?case="
            + demo_case
        )
    elif urlsplit(url).scheme not in ("http", "https"):
        raise ValueError("Unsupported URL")
    trace = trace or Trace()
    if browser is None:
        with sync_playwright() as pw, pw.chromium.launch(channel="chrome") as chrome:
            return run(
                plan,
                data,
                width=width,
                trace=trace,
                demo_case=demo_case,
                browser=chrome,
            )
    trace.record(
        "start", form=plan["form"], version=plan["version"], profile=plan["profile"]
    )
    k = Kernel(browser, url, width, p, trace)
    try:
        return execute(k, plan, fields)
    except (TimeoutError, BrowserTimeout):
        return "TIMEOUT"
    except BrowserError:
        if k.page.is_closed() or (hasattr(k, "parent") and k.parent.is_closed()):
            return "WINDOW_LOST"
        raise
    finally:
        k.page.context.close()
        k.reference.context.close()


def execute(k, plan, fields):
    from time import monotonic

    vision = Vision(k.profile)
    if not vision.marker(k.stable(monotonic() + 4), k.template(plan["pageMarker"])):
        return "PAGE_MISMATCH"
    skills = []
    for field in fields:
        skill = REGISTRY[field["skill"]](k, {**field, "pageMarker": plan["pageMarker"]})
        result = skill.run()
        k.trace.record("field", field=field["id"], result=result)
        if result != "SUCCESS":
            return result
        skills.append(skill)
    frame = k.stable(monotonic() + 4)
    for skill in skills:
        result = skill.check(vision.observe(frame, skill.label, skill.target))
        if result != "SUCCESS":
            return result
    return "SUCCESS"
