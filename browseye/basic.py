"""Run the dense basic-information script in a clean session without saving."""

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright

from .dense import PLAN, Contract
from .kernel import Kernel
from .trace import Trace


class BasicKernel(Kernel):
    def pause(self):
        self.page.wait_for_timeout(370)


class Report(Trace):
    def record(self, event, **data):
        super().record(event, **data)
        if event in ("field", "checked"):
            print(event, data, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--show", action="store_true")
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--snapshot", type=Path)
    args = parser.parse_args()
    with (
        sync_playwright() as pw,
        pw.chromium.launch(channel="chrome", headless=not args.show) as browser,
    ):
        k = BasicKernel(browser, PLAN["url"], args.width, {}, Report())
        job = Contract(k)
        try:
            print(job.run(), job.scans, job.windows, flush=True)
        finally:
            if args.snapshot:
                k.page.screenshot(path=args.snapshot)
        if args.show:
            k.reference.close()
            k.page.bring_to_front()
            k.page.wait_for_event("close", timeout=0)


if __name__ == "__main__":
    main()
