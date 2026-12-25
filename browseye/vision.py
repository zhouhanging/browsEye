"""Pixel measurements stay inside this module. No pointing actions."""

import cv2 as cv
import numpy as np


def mask(image, color):
    rgb = np.array(list(bytes.fromhex(color[1:])), dtype=int)
    return cv.inRange(image, tuple(map(int, rgb - 5)), tuple(map(int, rgb + 5)))


def boxes(binary):
    contours, _ = cv.findContours(binary, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    return [cv.boundingRect(c) for c in contours]


def ink(image, dark=False, text=34):
    gray = cv.cvtColor(image, cv.COLOR_RGB2GRAY)
    # Estimate the background separately on every scan line.
    bg = np.median(gray, axis=1, keepdims=True)
    fg = gray > (bg + 255) * 0.5 if dark else gray < (bg + text) * 0.5
    return fg.astype(np.uint8) * 255


def crop(binary):
    x, y, w, h = cv.boundingRect(binary)
    return binary[y : y + h, x : x + w]


def score(a, b):
    a, b = crop(a), crop(b)
    if not a.size or not b.size:
        return 0.0
    h, w = a.shape
    if abs(b.shape[1] / b.shape[0] * h - w) > max(3, w * 0.06):
        return 0.0
    b = cv.resize(b, (w, h), interpolation=cv.INTER_AREA)
    # Include the least similar character-sized region to penalise near duplicates.
    parts = max(1, round(w / h))

    def overlap(pair):
        x, y = pair
        return (
            2
            * np.logical_and(x, y).sum()
            / max(1, np.count_nonzero(x) + np.count_nonzero(y))
        )

    local = min(
        map(overlap, zip(np.array_split(a, parts, 1), np.array_split(b, parts, 1)))
    )
    return float(min(local, overlap((a, b))))


def changed(a, b):
    if a is None or a.shape != b.shape:
        return True
    diff = cv.cvtColor(cv.absdiff(a, b), cv.COLOR_RGB2GRAY)
    changed_pixels = cv.threshold(diff, 15, 255, cv.THRESH_BINARY)[1]
    _, _, width, height = cv.boundingRect(changed_pixels)
    if width <= 3 and 10 <= height <= 60:
        return False
    return cv.countNonZero(changed_pixels) > 10


def rows(binary):
    # Horizontal projection, bridge small gaps within a glyph.
    projection = binary.max(axis=1, keepdims=True)
    merged = cv.morphologyEx(projection, cv.MORPH_CLOSE, np.ones((5, 1), np.uint8))
    return sorted((y, y + h) for _, y, _, h in boxes(merged) if h >= 5)


class Vision:
    def __init__(self, profile):
        self.p = profile
        self.text = profile.get("textLevel", 34)
        self.status = {
            key: np.array(value, np.uint8)
            for key, value in profile.get("templates", {}).items()
        }
        self.threshold = profile["threshold"]
        self.dark = profile.get("dark", False)

    def marker(self, frame, template):
        image = ink(frame, self.dark, self.text)
        if any(i < j for i, j in zip(image.shape, template.shape)):
            return False
        return (
            cv.minMaxLoc(cv.matchTemplate(image, template, cv.TM_CCOEFF_NORMED))[1]
            >= self.threshold
        )

    def field(self, frame, label):
        candidates = []
        for state in ("focus", "closedFocus", "accepted", "error", "idle"):
            if state not in self.p:
                continue
            for x, y, w, h in boxes(
                cv.dilate(mask(frame, self.p[state]), np.ones((5, 5), np.uint8))
            ):
                # Undo dilation margin before measuring the adjacent label.
                x, y, w, h = x + 2, y + 2, w - 4, h - 4
                if w < 2 * h or h < 20:
                    continue
                above = frame[max(0, y - h) : y, x : x + w]
                if (
                    not above.size
                    or score(ink(above, self.dark, self.text), label) < self.threshold
                ):
                    continue
                content = ink(
                    frame[y + 4 : y + h - 4, x + 4 : x + w - 4], self.dark, self.text
                )
                if state == "focus" and h >= 60:
                    # A blinking insertion caret is taller than the surrounding glyphs.
                    tall = np.flatnonzero(
                        np.count_nonzero(content, axis=0) > content.shape[0] * 0.62
                    )
                    if 0 < len(tall) <= 3 and tall[-1] - tall[0] <= 2:
                        content[:, tall] = 0
                candidates.append(
                    (
                        "focus" if state == "closedFocus" else state,
                        content,
                        (x, y, w, h),
                    )
                )
        return candidates[0] if len(candidates) == 1 else ("unknown", None, None)

    def observe(self, frame, label, target):
        state, content, rect = self.field(frame, label)
        result = {
            "state": state,
            "value": score(content, target) if rect else 0.0,
            "panel": False,
            "active": None,
            "scores": [],
            "empty": False,
            "loading": False,
        }
        if not rect:
            return result
        x, y, w, h = rect
        panels = [
            (a, b, c, d)
            for a, b, c, d in boxes(mask(frame, self.p["panel"]))
            if abs(x - a) < h
            and abs(w - c) < h
            and (b >= y + h - 2 or b + d <= y + 2)
            and min(abs(y + h - b), abs(b + d - y)) < h
            and d > 12
        ]
        if not panels:
            if self.status and state == "idle":
                below = frame[y + h : y + 3 * h, x : x + w]
                # The next focused control can start inside the status band.
                for left, top, width, height in boxes(mask(frame, self.p["focus"])):
                    if (
                        width > height >= 18
                        and y + h < top < y + 3 * h
                        and left < x + w
                        and left + width > x
                    ):
                        below = below[: top - y - h]
                if below.size:
                    for status in ("error", "accepted"):
                        if (
                            score(ink(below, self.dark, self.text), self.status[status])
                            >= self.threshold
                        ):
                            result["state"] = status
                            break
            return result
        result["panel"] = True
        if len(panels) != 1:
            return result
        a, b, c, d = panels[0]
        region = frame[b + 3 : b + d - 3, a + 3 : a + c - 3]
        result["empty"] = cv.countNonZero(mask(region, self.p["empty"])) > 8
        result["loading"] = cv.countNonZero(mask(region, self.p["loading"])) > 8
        highlight = mask(region, self.p["active"])
        binary = ink(region, self.dark, self.text)
        if self.status:
            msg = ink(
                region,
                self.dark,
                self.p.get("messageStyle", {}).get("textLevel", self.text),
            )
            for name in ("empty", "loading"):
                result[name] = score(msg, self.status[name]) >= self.threshold
        active = []
        for i, (start, end) in enumerate(rows(binary)):
            result["scores"].append(round(score(binary[start:end], target), 5))
            if np.mean(highlight[start:end] > 0) > 0.45:
                active.append(i)
        if len(active) == 1:
            result["active"] = active[0]
        return result

    def focused_button(self, frame, label):
        """Check the entire caption inside a visible focus ring."""
        matches = 0
        for x, y, w, h in boxes(mask(frame, self.p["focus"])):
            if h >= 18 and w > h:
                content = ink(
                    frame[y + 3 : y + h - 3, x + 3 : x + w - 3], self.dark, self.text
                )
                matches += score(content, label) >= self.threshold
        return matches == 1
