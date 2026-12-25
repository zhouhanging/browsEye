from html import escape
from time import monotonic
from urllib.parse import quote

import cv2 as cv
import numpy as np
from playwright.sync_api import Error as BrowserError

from .vision import changed, crop, ink


def pixels(page):
    raw = np.frombuffer(page.screenshot(timeout=3000), np.uint8)
    return cv.cvtColor(cv.imdecode(raw, cv.IMREAD_COLOR), cv.COLOR_BGR2RGB)


class VisualKernel:
    """Shared reference rendering and stability checks for both browser drivers."""

    def prepare(self, profile, trace):
        self.profile, self.trace = profile, trace
        if "status" in profile:
            profile["templates"] = {
                name: self.template(
                    text,
                    profile.get("messageStyle")
                    if name in ("loading", "empty")
                    else None,
                ).tolist()
                for name, text in profile["status"].items()
            }

    def template(self, text, style=None):
        style = style or self.profile
        # Independent offline rendering, never inject into the target.
        dark = self.profile.get("dark", False)
        colors = (
            "background:#222233;color:white"
            if dark
            else "color:" + style.get("foreground", "#142338")
        )
        html = (
            '<meta charset=utf-8><body style="'
            + colors
            + ";white-space:pre;font:"
            + style["font"]
            + '">'
            + escape(text)
        )
        image = self.reference_frame(html)
        return crop(ink(image, dark, style.get("textLevel", 34)))

    def stable(self, deadline, blur=False, *, changed_only=False):
        quiet = self.profile["blurMs" if blur else "quietMs"] / 1000
        last = None
        while monotonic() < deadline:
            frame = self.frame()
            now = monotonic()
            if changed(last, frame):
                since = now
                last = frame
            elif now - since >= quiet and now < deadline:
                self.trace.frame(frame)
                return frame
            self.pause()
        raise TimeoutError


class Kernel(VisualKernel):
    def __init__(self, browser, url, width, profile, trace):
        self.page = browser.new_page(
            viewport={"width": width, "height": 800}, accept_downloads=False
        )
        self.reference = browser.new_page(viewport={"width": 1500, "height": 80})
        self.prepare(profile, trace)
        self.page.goto(url, wait_until="load", timeout=15000)
        self.entry = self.page.url

    def reference_frame(self, html):
        self.reference.goto("data:text/html;charset=utf-8," + quote(html))
        return pixels(self.reference)

    def frame(self):
        return pixels(self.page)

    def pause(self):
        self.page.wait_for_timeout(45)

    def press(self, key):
        self.trace.record("key", key=key)
        self.page.keyboard.press(key)

    def enter(self, text):
        self.press("ControlOrMeta+a")
        self.trace.record("input")
        self.page.keyboard.insert_text(text)

    def open_child(self, deadline):
        parent = self.page
        if len(parent.context.pages) != 1:
            return False
        with parent.expect_popup(timeout=self.remaining(deadline)) as event:
            self.press("Enter")
        child = event.value
        child.wait_for_load_state("load", timeout=self.remaining(deadline))
        if child.opener() != parent or len(parent.context.pages) != 2:
            return False
        self.parent = parent
        self.page = child
        self.trace.record("native", action="进入子窗口")
        return True

    def confirm_child(self, deadline):
        child = self.page
        if len(child.context.pages) != 2 or self.parent.is_closed():
            return False
        with child.expect_event("close", timeout=self.remaining(deadline)):
            try:
                self.press("Enter")
            except BrowserError:
                if not child.is_closed():
                    raise
        self.page = self.parent
        if self.page.is_closed() or len(self.page.context.pages) != 1:
            return False
        self.page.bring_to_front()
        self.trace.record("native", action="返回父窗口")
        return True

    @staticmethod
    def remaining(deadline):
        ms = int((deadline - monotonic()) * 1000)
        if ms <= 0:
            raise TimeoutError
        return ms

    def choose_file(self, path, deadline):
        source = self.page
        if len(source.context.pages) != 1:
            return False
        with source.expect_file_chooser(
            timeout=min(2500, self.remaining(deadline))
        ) as event:
            self.press("Enter")
        chooser = event.value
        if (
            chooser.page != source
            or source.url != self.entry
            or len(source.context.pages) != 1
        ):
            return False
        chooser.set_files(str(path), timeout=self.remaining(deadline))
        self.trace.record("native", action="已交付附件")
        return True
