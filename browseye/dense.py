"""Full-form discovery, then follow the keyboard focus using image regions."""

from dataclasses import dataclass
from pathlib import Path

import cv2 as cv
import numpy as np
import yaml

from .vision import boxes, mask

FORM = Path(__file__).resolve().parents[1] / "examples/basic"
PLAN = yaml.safe_load((FORM / "form.yaml").read_text())
FIELDS = PLAN["fields"]


def glyph(rgb):
    gray = cv.cvtColor(rgb, cv.COLOR_RGB2GRAY)
    delta = np.maximum(0, np.median(gray, axis=1, keepdims=True) - gray)
    x, y, w, h = cv.boundingRect((delta > 62).astype("uint8"))
    return delta[y : y + h, x : x + w].astype("float32")


def similarity(a, b):
    if not a.size or not b.size:
        return 0.0
    h, w = a.shape
    if abs(h - b.shape[0]) > 2 or abs(w - b.shape[1]) > 2:
        return 0.0
    padded = cv.copyMakeBorder(a, 3, 3, 3, 3, cv.BORDER_CONSTANT, value=0)
    return float(cv.minMaxLoc(cv.matchTemplate(padded, b, cv.TM_CCORR_NORMED))[1])


@dataclass(frozen=True)
class Region:
    x: int
    y: int
    w: int
    h: int

    def caption(self, frame):
        return glyph(
            frame[max(0, self.y - self.h) : self.y - 3, self.x : self.x + self.w]
        )

    def content(self, frame):
        return glyph(
            frame[
                self.y + 4 : self.y + self.h - 4, self.x + 6 : self.x + self.w - self.h
            ]
        )

    def focused(self, frame):
        area = frame[self.y : self.y + self.h, self.x : self.x + self.w]
        return all(
            np.mean(cv.inRange(edge, (170, 0, 0), (210, 15, 28)) > 0) > 0.67
            for edge in (area[:1], area[-1:])
        )

    def active_row(self, frame):
        # Search vertically in the same column, below or above the field.
        limit = 8 * self.h
        bands = [
            frame[self.y + self.h : self.y + self.h + limit],
            frame[max(0, self.y - limit) : self.y],
        ]
        hits = []
        for band in bands:
            if not band.size:
                continue
            area = band[:, self.x : self.x + self.w]
            for x, y, w, h in boxes(mask(area, "#f3f3f5")):
                if w > self.w * 0.8 and self.h * 0.7 < h < self.h * 1.3:
                    hits.append(glyph(area[y : y + h, x : x + w]))
        return hits[0] if len(hits) == 1 else None


def discover(frame):
    border = cv.bitwise_or(mask(frame, "#e1e5eb"), mask(frame, "#c7020d"))
    contours = cv.findContours(
        cv.dilate(border, np.ones((7, 7), np.uint8)),
        cv.RETR_LIST,
        cv.CHAIN_APPROX_SIMPLE,
    )[0]
    candidates = [
        Region(x + 3, y + 3, w - 6, h - 6)
        for x, y, w, h in map(cv.boundingRect, contours)
        if w > 180 and 38 <= h <= 50
    ]
    return sorted(candidates, key=lambda r: (r.y, r.x))


def load_labels(suffix=""):
    return [
        cv.imread(str(FORM / "labels" / f"{i}{suffix}.png"), 0).astype("float32")
        for i in range(len(FIELDS))
    ]


def locate(frame, labels):
    candidates = discover(frame)
    captions = [r.caption(frame) for r in candidates]
    result = []
    for label in labels:
        hits = [
            r
            for r, c in zip(candidates, captions, strict=True)
            if similarity(c, label) > 0.94
        ]
        if len(hits) != 1:
            raise ValueError("LABEL_MISMATCH")
        result.append(hits[0])
    if len(set(result)) != len(labels):
        raise ValueError("AMBIGUOUS_LAYOUT")
    return result


class Contract:
    """Only the basic demo. Reacquire the form after a layout change, never click."""

    def __init__(self, kernel):
        self.k = kernel
        self.labels = load_labels()
        self.scans = 0
        self.windows = 0
        self.targets = []
        from html import escape

        for _, kind, text in FIELDS:
            value = text + ".00" if kind == "amount" else text
            self.targets.append(
                glyph(
                    kernel.reference_frame(
                        '<meta charset=utf-8><body style="font:14px sans-serif;color:#4f5b6d">'
                        + escape(value)
                    )
                )
            )

    def full(self, frame):
        self.scans += 1
        try:
            self.regions = locate(frame, self.labels)
        except ValueError:
            self.labels = load_labels("@2")
            self.regions = locate(frame, self.labels)
        self.shape = frame.shape
        self.k.trace.record(
            "layout", count=len(self.regions), rows=len({r.y for r in self.regions})
        )

    def read(self):
        self.k.pause()
        return self.k.frame()

    def field(self, i, frame):
        self.windows += 1
        r = self.regions[i]
        if (
            frame.shape != self.shape
            or similarity(r.caption(frame), self.labels[i]) < 0.94
        ):
            self.full(frame)
            r = self.regions[i]
        if not r.focused(frame):
            raise ValueError("FOCUS_LOST")
        return r

    def verify(self, i, frame):
        r = self.regions[i]
        result = similarity(r.content(frame), self.targets[i])
        if result < 0.96:
            raise ValueError(f"VALUE_MISMATCH {FIELDS[i][0]} {result:.3f}")
        return result

    def choose(self, i, r):
        seen = []
        for _ in range(12):
            self.k.press("ArrowDown")
            frame = self.read()
            if not r.focused(frame):
                raise ValueError("FOCUS_LOST")
            active = r.active_row(frame)
            if active is None:
                raise ValueError("NO_HIGHLIGHT")
            if similarity(active, self.targets[i]) >= 0.96:
                again = self.read()
                current = r.active_row(again)
                if (
                    not r.focused(again)
                    or current is None
                    or similarity(current, self.targets[i]) < 0.96
                ):
                    raise ValueError("LIST_CHANGED")
                self.k.press("Enter")
                return
            if any(similarity(active, old) > 0.98 for old in seen):
                break
            seen.append(active)
        raise ValueError("NOT_FOUND")

    def run(self):
        frame = self.read()
        self.full(frame)
        for i, region in enumerate(self.regions):
            if FIELDS[i][1] == "preserve":
                self.verify(i, frame)
            elif region.content(frame).max(initial=0) > 120:
                raise ValueError("NOT_EMPTY")
        for i, (name, kind, value) in enumerate(FIELDS):
            self.k.press("Tab")
            frame = self.read()
            r = self.field(i, frame)
            if i:
                self.verify(i - 1, frame)
            if kind == "select":
                self.choose(i, r)
            elif kind == "date":
                self.k.press("Enter")
                frame = self.read()
                if not r.focused(frame) or not calendar_visible(r, frame):
                    raise ValueError("NO_CALENDAR")
                self.k.enter(value)
                if not r.focused(self.read()):
                    raise ValueError("FOCUS_LOST")
                self.k.press("Enter")
            elif kind == "preserve":
                self.verify(i, frame)
            else:
                self.k.enter(value)
            self.k.trace.record("field", field=name, result="FILLED")
            self.read()
        self.k.press("Tab")
        frame = self.read()
        self.full(frame)
        for i, (name, _, _) in enumerate(FIELDS):
            value = self.verify(i, frame)
            self.k.trace.record("checked", field=name, value=round(value, 3))
        return "SUCCESS"


def calendar_visible(r, frame):
    # Require a seven-column grid of small glyphs adjacent to the date field.
    for a in (
        frame[max(0, r.y - 330) : r.y, r.x : r.x + min(r.w, 320)],
        frame[r.y + r.h : r.y + r.h + 330, r.x : r.x + min(r.w, 320)],
    ):
        if not a.size:
            continue
        ink = cv.cvtColor(a, cv.COLOR_RGB2GRAY) < 175
        lines = 0
        for y in range(0, len(ink) - 18, 18):
            bands = np.where(np.any(ink[y : y + 18], axis=0))[0]
            if len(bands) and (np.diff(bands) > 12).sum() == 6:
                lines += 1
        if lines >= 3:
            return True
    return False
