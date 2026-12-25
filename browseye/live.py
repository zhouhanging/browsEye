"""One foreground field job. All frames arrive through a private process pipe."""

import json
import sys
from time import monotonic

import cv2 as cv
import numpy as np

from .engine import profile
from .kernel import VisualKernel
from .skills import REGISTRY
from .trace import Trace


def send(op, **data):
    print(json.dumps(dict(op=op, **data), ensure_ascii=False), flush=True)


def request(op, **data):
    send(op, **data)
    answer = json.loads(sys.stdin.buffer.readline())
    return answer["data"]


# Display P3 and sRGB share a transfer curve. Transform linear RGB only
# inside the changed rectangle, then quantize back to sRGB bytes.
_u = np.arange(256, dtype=np.float32) / 255
_linear = np.where(_u <= 0.04045, _u / 12.92, ((_u + 0.055) / 1.055) ** 2.4)
_v = np.linspace(0, 1, 65536)
_encoded = np.rint(
    255 * np.where(_v <= 0.0031308, 12.92 * _v, 1.055 * _v ** (1 / 2.4) - 0.055)
).astype(np.uint8)
_matrix = np.float32(
    [[1.22494, -0.22494, 0], [-0.042057, 1.042057, 0], [-0.019638, -0.078636, 1.098274]]
)


def normalize(rgb):
    linear = cv.transform(cv.LUT(rgb, _linear), _matrix)
    np.clip(linear, 0, 1, out=linear)
    rgb[:] = _encoded[(linear * 65535).astype(np.uint16)]


def receive(header, canvas=None, p3=False):
    size = header["bytes"]
    if not size:
        if canvas is None:
            raise ValueError("Missing baseline")
        return canvas
    data = sys.stdin.buffer.read(size)
    if len(data) != size:
        raise EOFError("Incomplete frame")
    h, w = header["height"], header["width"]
    rect = header.get("rect")
    if rect is None:
        return cv.cvtColor(
            np.frombuffer(data, np.uint8).reshape(h, w, 4), cv.COLOR_BGRA2RGB
        )
    x, y, rw, rh = (rect[k] for k in ("x", "y", "width", "height"))
    patch = np.frombuffer(data, np.uint8).reshape(rh, rw, 4)
    if canvas is None or canvas.shape[:2] != (h, w):
        if (x, y, rw, rh) != (0, 0, w, h):
            raise ValueError("Missing baseline")
        canvas = np.empty((h, w, 3), np.uint8)
    cv.cvtColor(patch, cv.COLOR_BGRA2RGB, dst=canvas[y : y + rh, x : x + rw])
    if p3:
        normalize(canvas[y : y + rh, x : x + rw])
    return canvas


class LiveTrace(Trace):
    def record(self, event, **data):
        if event in ("field", "checked", "layout"):
            send("progress", stage=event, **data)
        if event == "observation":
            send("observe", **data)


class DesktopKernel(VisualKernel):
    def __init__(self, style, width, p3):
        self.p3 = p3
        self.cache = {}
        self.canvas = None
        self.version = 0
        self.width = width
        self.prepare(profile(style), LiveTrace())

    def reference_frame(self, html):
        if html not in self.cache:
            self.cache[html] = scaled(
                receive(request("reference", html=html)), 1500 if self.width else 0
            )
        return self.cache[html]

    def frame(self, quiet=160, after=0, timeout=5000):
        header = request("frame", quiet=quiet, after=after, timeout=timeout)
        self.version = header["version"]
        self.canvas = receive(header, self.canvas, self.p3)
        return scaled(self.canvas, self.width)

    def stable(self, deadline, blur=False, *, changed_only=False):
        quiet = self.profile["blurMs" if blur else "quietMs"]
        frame = self.frame(
            quiet,
            self.version if changed_only else 0,
            max(1, int((deadline - monotonic()) * 1000)),
        )
        if monotonic() >= deadline:
            raise TimeoutError
        return frame

    def pause(self):
        # The frame subscription handles settling after input.
        pass

    def press(self, key):
        request("key", key=key)

    def enter(self, text):
        request("input", text=text)


def scaled(frame, width):
    scale = width / frame.shape[1]
    if not width or scale == 1:
        return frame
    return cv.resize(frame, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)


def main(config):
    if config["skill"] == "ContractBasic":
        from .dense import Contract

        kernel = DesktopKernel("light", config["width"], config["p3"])
        contract = Contract(kernel)
        try:
            if config["execute"]:
                return contract.run()
            contract.full(contract.read())
            return "OBSERVED"
        except ValueError as error:
            return str(error)
    kernel = DesktopKernel(config["profile"], 0, config["p3"])
    field = {
        "label": config["label"],
        "id": "live",
        "text": config["target"],
        "terms": [config["target"]],
        "timeoutMs": 20000,
        "maxRetries": 0,
        "maxSteps": 20,
    }
    skill = REGISTRY[config["skill"]](kernel, field)
    if config["execute"]:
        return skill.run()
    skill.deadline = monotonic() + 6
    result = skill.observe()
    return "UNRECOGNIZED" if result["state"] == "unknown" else "OBSERVED"


if __name__ == "__main__":
    try:
        send("end", result=main(json.loads(sys.stdin.buffer.readline())))
    except TimeoutError:
        send("end", result="TIMEOUT")
