from time import monotonic

from .vision import Vision


class Field:
    def __init__(self, kernel, field):
        self.k = kernel
        self.f = field
        self.v = Vision(kernel.profile)
        self.label = kernel.template(field["label"])
        self.target = kernel.template(field["text"])
        kernel.trace.calibration(kernel.profile, self.label, self.target)

    def observe(self, blur=False):
        frame = self.k.stable(self.deadline, blur)
        o = self.v.observe(frame, self.label, self.target)
        self.k.trace.record("observation", field=self.f["id"], **o)
        return o

    def finish(self):
        o = self.observe()
        if o["state"] != "focus" or o["panel"] or o["value"] < self.v.threshold:
            return "VALUE_MISMATCH"
        self.k.press("Tab")
        return self.check(self.observe(True))

    def check(self, o):
        if o["state"] == "error":
            return "VALIDATION_FAILED"
        if o["state"] == "unknown" or o["panel"]:
            return "UNRECOGNIZED"
        if o["value"] < self.v.threshold:
            return "VALUE_MISMATCH"
        return "SUCCESS" if o["state"] == "accepted" else "UNRECOGNIZED"

    def run(self):
        self.deadline = monotonic() + self.f["timeoutMs"] / 1000
        if self.observe()["state"] != "focus":
            return "FOCUS_LOST"
        self.k.enter(self.f["text"])
        return self.finish()


class RemoteSelect(Field):
    def run(self):
        for attempt, term in enumerate(self.f["terms"][: self.f["maxRetries"] + 1]):
            self.deadline = monotonic() + self.f["timeoutMs"] / 1000
            if attempt:
                self.k.press("Escape")
            if self.observe()["state"] != "focus":
                return "FOCUS_LOST"
            if self.k.profile.get("openKey"):
                self.k.press(self.k.profile["openKey"])
                opened = self.observe()
                if opened["state"] != "focus" or not opened["panel"]:
                    return "UNRECOGNIZED"
            self.k.enter(term)
            result = self.search(self.k.template(term))
            if result not in ("EMPTY_RESULT", "NOT_FOUND"):
                return result
        return result

    def search(self, query):
        # This variant requires a fully visible list, without virtual scrolling.
        visited = set()
        baseline = None
        for step in range(self.f["maxSteps"] + 1):
            frame = self.k.stable(self.deadline)
            o = self.v.observe(frame, self.label, self.target)
            self.k.trace.record("observation", field=self.f["id"], **o)
            if o["state"] != "focus":
                return "FOCUS_LOST"
            if self.v.observe(frame, self.label, query)["value"] < self.v.threshold:
                return "VALUE_MISMATCH"
            if not o["panel"]:
                return "UNRECOGNIZED"
            while o["loading"]:
                frame = self.k.stable(self.deadline, changed_only=True)
                o = self.v.observe(frame, self.label, self.target)
                self.k.trace.record("observation", field=self.f["id"], **o)
                if self.v.observe(frame, self.label, query)["value"] < self.v.threshold:
                    return "VALUE_MISMATCH"
                if o["state"] != "focus" or not o["panel"]:
                    return "UNRECOGNIZED"
            if o["empty"]:
                return "EMPTY_RESULT"
            scores = o["scores"]
            matches = [i for i, s in enumerate(scores) if s >= self.v.threshold]
            if len(matches) > 1 or not scores:
                return "UNRECOGNIZED"
            if baseline is None:
                baseline = scores
            if len(scores) != len(baseline) or any(
                abs(a - b) > 0.08 for a, b in zip(scores, baseline)
            ):
                return "INCOMPLETE"
            i = o["active"]
            if i is not None:
                if matches == [i]:
                    again = self.observe()
                    if again != o:
                        return "UNRECOGNIZED"
                    self.k.press("Enter")
                    return self.finish()
                if i in visited:
                    return "INCOMPLETE"
                visited.add(i)
                if len(visited) == len(scores):
                    return "NOT_FOUND"
            elif step:
                return "UNRECOGNIZED"
            if step < self.f["maxSteps"]:
                self.k.press("ArrowDown")
        return "INCOMPLETE"


class NativeField(Field):
    def ready(self):
        self.deadline = monotonic() + self.f["timeoutMs"] / 1000
        action = self.k.template(self.f["actionLabel"])
        frame = self.k.stable(self.deadline)
        o = self.v.observe(frame, self.label, self.target)
        self.k.trace.record("observation", field=self.f["id"], **o)
        return (
            o["state"] == "focus"
            and self.v.observe(frame, self.label, action)["value"] >= self.v.threshold
        )


class WindowSelect(NativeField):
    def run(self):
        if not self.ready():
            return "FOCUS_LOST"
        if not self.k.open_child(self.deadline):
            return "WINDOW_MISMATCH"
        marker = self.k.template(self.f["childMarker"])
        if not self.v.marker(self.k.stable(self.deadline), marker):
            return "PAGE_MISMATCH"
        field = {
            **self.f,
            "label": self.f["childLabel"],
            "id": self.f["id"] + ".child",
            "timeoutMs": self.k.remaining(self.deadline),
            "maxRetries": 0,
        }
        result = RemoteSelect(self.k, field).run()
        if result != "SUCCESS":
            return result
        confirm = self.k.template(self.f["confirmLabel"])
        if not self.v.focused_button(self.k.stable(self.deadline), confirm):
            return "FOCUS_LOST"
        if not self.k.confirm_child(self.deadline):
            return "WINDOW_MISMATCH"
        self.k.trace.calibration(self.k.profile, self.label, self.target)
        if not self.v.marker(
            self.k.stable(self.deadline), self.k.template(self.f["pageMarker"])
        ):
            return "PAGE_MISMATCH"
        result = self.check(self.observe(True))
        if result == "SUCCESS":
            self.k.press("Tab")
        return result


class FileUpload(NativeField):
    def run(self):
        if not self.ready():
            return "FOCUS_LOST"
        if not self.k.choose_file(self.f["attachment"], self.deadline):
            return "CHOOSER_MISMATCH"
        outcome = self.check(self.observe(True))
        if outcome != "SUCCESS":
            return outcome
        marker = self.k.template(self.f["successMarker"])
        if not self.v.marker(self.k.stable(self.deadline), marker):
            return "UNRECOGNIZED"
        return "SUCCESS"


REGISTRY = {
    "RemoteSelect": RemoteSelect,
    "TextInput": Field,
    "WindowSelect": WindowSelect,
    "FileUpload": FileUpload,
}
