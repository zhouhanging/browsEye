import json
from time import monotonic

import cv2 as cv


class Trace:
    def __init__(self, directory=None):
        self.events = []
        self.directory = directory
        if directory:
            directory.mkdir(parents=True, exist_ok=False)

    def record(self, event, **detail):
        item = dict(event=event, time=monotonic(), **detail)
        self.events.append(item)
        if self.directory:
            with (self.directory / "events.jsonl").open("a") as fp:
                print(json.dumps(item, ensure_ascii=False), file=fp)

    def frame(self, image):
        if self.directory:
            name = f"{len(self.events):05}.png"
            cv.imwrite(str(self.directory / name), cv.cvtColor(image, cv.COLOR_RGB2BGR))
            self.record("frame", file=name)

    def calibration(self, profile, label, target):
        if self.directory:
            prefix = str(len(self.events))
            for kind, image in [("label", label), ("target", target)]:
                cv.imwrite(str(self.directory / (prefix + kind + ".png")), image)
            self.record(
                "calibration",
                profile=profile,
                label=prefix + "label.png",
                target=prefix + "target.png",
            )
