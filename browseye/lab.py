"""Loopback-only viewer for the predefined Naive UI exercises."""

import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock, Thread
from time import monotonic
from uuid import uuid4

import cv2 as cv

from .engine import ROOT, read, run
from .trace import Trace

HOST = "127.0.0.1:4317"
APPLICATION_CASES = {
    "application": "SUCCESS",
    "popup-cancel": "VALUE_MISMATCH",
    "wrong-return": "VALUE_MISMATCH",
    "upload-reject": "VALIDATION_FAILED",
    "no-receipt": "UNRECOGNIZED",
    "no-chooser": "TIMEOUT",
}
CASES = {
    **APPLICATION_CASES,
    "normal": "SUCCESS",
    "first": "SUCCESS",
    "duplicate": "UNRECOGNIZED",
    "empty": "EMPTY_RESULT",
    "retry": "SUCCESS",
    "slow": "SUCCESS",
    "reject": "VALIDATION_FAILED",
}
lock = Lock()


class Session(Trace):
    def __init__(self, case):
        super().__init__()
        self.case = case
        self.id = uuid4().hex
        self.start = monotonic()
        self.images = {}
        self.steps = []
        self.actions = []
        self.result = None

    def record(self, event, **data):
        super().record(event, **data)
        if event == "key":
            self.actions.append(data["key"])
        elif event == "input":
            self.actions.append("输入文字")
        elif event == "native":
            self.actions.append(data["action"])
        elif event == "observation":
            self.step(data)

    def frame(self, image):
        self.image = cv.imencode(".png", cv.cvtColor(image, cv.COLOR_RGB2BGR))[
            1
        ].tobytes()

    def step(self, obs):
        with lock:
            index = len(self.steps)
            self.images[str(index)] = self.image
            self.steps.append(
                {
                    "actions": self.actions,
                    "obs": obs,
                    "seconds": round(monotonic() - self.start, 1),
                }
            )
            self.actions = []

    def execute(self):
        try:
            plan = read(
                ROOT
                / "examples/naive"
                / (
                    "application.yaml"
                    if self.case in APPLICATION_CASES
                    else "form.yaml"
                )
            )
            if plan["url"] not in ("naive-demo", "application-demo"):
                raise ValueError("Expected local demo")
            result = run(
                plan, read(ROOT / "examples/data.yaml"), trace=self, demo_case=self.case
            )
        except Exception as exc:  # noqa: BLE001 - release the run slot on any worker failure
            print(type(exc).__name__, str(exc), flush=True)
            result = "ERROR"
        with lock:
            self.result = result

    def status(self):
        return {
            "id": self.id,
            "case": self.case,
            "expected": CASES[self.case],
            "result": self.result,
            "steps": self.steps,
        }


current = None


def start(case):
    global current
    with lock:
        if current and current.result is None:
            return False
        current = Session(case)
        Thread(target=current.execute, daemon=True).start()
        return True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, data, mime="application/json"):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.send_error(403)
        if self.path == "/":
            return self.reply(
                (ROOT / "browseye/lab.html").read_bytes(), "text/html; charset=utf-8"
            )
        with lock:
            if self.path == "/status":
                payload = json.dumps(current.status()).encode()
                mime = "application/json"
            elif self.path.startswith("/frame/" + current.id + "/"):
                payload = current.images.get(self.path.split("/")[-1])
                mime = "image/png"
            else:
                payload = None
        if not payload:
            return self.send_error(404)
        self.reply(payload, mime)

    def do_POST(self):
        if (
            self.headers.get("Host") != HOST
            or self.headers.get("Origin") != "http://" + HOST
        ):
            return self.send_error(403)
        case = self.path.removeprefix("/run/")
        if not self.path.startswith("/run/") or case not in CASES:
            return self.send_error(400)
        if not start(case):
            return self.send_error(409)
        self.reply(b"{}")


if __name__ == "__main__":
    port = 0 if "--desktop" in sys.argv else 4317
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        HOST = f"127.0.0.1:{server.server_port}"
        start("normal")
        print("browsEye http://" + HOST, flush=True)
        server.serve_forever()
