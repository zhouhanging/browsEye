import argparse
import json
from pathlib import Path

from .engine import DEMO_URLS, ROOT, compile_plan, read, run
from .skills import REGISTRY
from .trace import Trace

parser = argparse.ArgumentParser()
parser.add_argument("--plan", default=ROOT / "examples/form.yaml")
parser.add_argument("--data", default=ROOT / "examples/data.yaml")
parser.add_argument("--check", action="store_true")
parser.add_argument("--case", default="")
parser.add_argument("--width", type=int, default=960)
parser.add_argument("--record", type=Path, help="Save demo frames to a new directory")
parser.add_argument("--catalog", action="store_true")
args = parser.parse_args()
if args.catalog:
    print(
        json.dumps(
            {
                "skills": sorted(REGISTRY),
                "profiles": sorted(p.stem for p in (ROOT / "profiles").glob("*.yaml")),
                "schema": read(ROOT / "docs/schema.yaml"),
            },
            ensure_ascii=False,
        )
    )
    raise SystemExit
plan, data = read(args.plan), read(args.data)
if args.check:
    print("OK", len(compile_plan(plan, data)))
else:
    if args.record and plan["url"] not in DEMO_URLS:
        parser.error("Recording is restricted to demo pages")
    trace = Trace(args.record)
    result = run(plan, data, width=args.width, trace=trace, demo_case=args.case)
    trace.record("end", result=result)
    print(result)
    if result != "SUCCESS":
        for event in trace.events:
            print(event)
        raise SystemExit(1)
