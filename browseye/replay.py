"""Re-evaluate saved observations without launching Chrome or replaying actions."""

import json
import sys
from pathlib import Path

import cv2 as cv

from .vision import Vision


def replay(directory):
    root = Path(directory)
    checked = 0
    for line in (root / "events.jsonl").read_text().splitlines():
        event = json.loads(line)
        if event["event"] == "calibration":
            vision = Vision(event["profile"])
            label = cv.imread(str(root / event["label"]), cv.IMREAD_GRAYSCALE)
            target = cv.imread(str(root / event["target"]), cv.IMREAD_GRAYSCALE)
        if event["event"] == "frame":
            frame = cv.cvtColor(cv.imread(str(root / event["file"])), cv.COLOR_BGR2RGB)
        if event["event"] == "observation":
            actual = vision.observe(frame, label, target)
            for key, value in actual.items():
                if value != event[key]:
                    raise ValueError(f"Observation {checked + 1}: {key} changed")
            checked += 1
    if not checked:
        raise ValueError("No recorded observations")
    return checked


if __name__ == "__main__":
    print("Matched observations:", replay(sys.argv[1]))
