"""Independent input replay, scoring and seed bootstrap for DiveBench.

Run from any directory with Python 3.10+. Standard library only. Reads local
release files and never contacts model services. This complements the complete
TypeScript state-machine verifier.
"""
import argparse
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parents[1] / "public" / "data"
TASKS = {
    "tracking": (11000, 5, 5, 0),
    "drag": (12000, 3, 1, 0),
    "menu": (9000, 3, 1, 0),
    "popup": (10000, 3, 2, 1),
    "sequence": (15000, 8, 1, 0),
    "redirect": (9000, 3, 3, 2),
}
MASK = 2**32 - 1


def require(ok, message):
    if not ok:
        raise ValueError(message)


def same(a, b, label, tol=1e-8):
    if a is None or b is None:
        require(a is b, f"{label}: {a} != {b}")
    else:
        require(abs(a - b) <= tol, f"{label}: {a} != {b}")


def rounded(n, places=3):
    return math.floor(n * 10**places + 0.5) / 10**places


def quantile(values, q):
    if not values:
        return None
    ordered = sorted(values)
    x = q * (len(ordered) - 1)
    i = math.floor(x)
    return rounded(ordered[i] + (ordered[math.ceil(x)] - ordered[i]) * (x - i))


def random_stream(seed):
    state = seed & MASK
    while True:
        state = (state + 0x6D2B79F5) & MASK
        a = ((state ^ (state >> 15)) * (state | 1)) & MASK
        b = a ^ ((a + (a ^ (a >> 7)) * (a | 61)) & MASK)
        yield (b ^ (b >> 14)) / 2**32


def bounds(block_means):
    rng = random_stream(0x5EEDA11)
    n = len(block_means)
    draws = [sum(block_means[int(next(rng) * n)] for _ in range(n)) / n for _ in range(4000)]
    return [quantile(draws, 0.025), quantile(draws, 0.975)]


def task_rng(seed, task):
    return random_stream(seed ^ (0x9857361 + ord(task[0]) * 2039))


def last_gate(task, seed):
    if task == "popup":
        rand = task_rng(seed, task)
        # Five wave records, three menu shuffles and draws, two file shuffles.
        for _ in range(5 * 4 + 3 * 3 + 2 * 2):
            next(rand)
        return 950 + int(next(rand) * 750)
    return {"tracking": 8800, "redirect": 6000}.get(task, 0)


def reflect(v, lower, upper):
    span = upper - lower
    x = (v - lower) % (span * 2)
    return rounded(lower + min(x, 2 * span - x), 0)


def replay_tracking(ep, scale, starts=None):
    rand = task_rng(ep["settings"]["seed"], "tracking")
    waves = []
    for i in range(5):
        angle = next(rand) * (math.pi * 2)
        speed = 124 + i * 26 + rounded(next(rand) * 56, 0)
        origin = 180 + int(next(rand) * 600), 155 + int(next(rand) * 260)
        dx, dy = (rounded(v * speed, 0) for v in (math.cos(angle), math.sin(angle)))
        waves.append((*origin, dx, dy, 36 - i * 2))
    hits, accepted = {}, {}
    first = {}
    attempts = 0
    held = None
    for index, event in enumerate(ep["events"]):
        data = event["input"]
        at = event["at"]
        action = data["type"]
        if action in ("stop", "move"):
            continue
        if action == "down":
            attempts += int(held is not None)
            held = (data["x"], data["y"])
            continue
        attempts += 1
        if action in ("key", "text"):
            continue
        point = data["x"], data["y"]
        if action == "up":
            start, held = held, None
            if start is None or math.dist(start, point) > 12:
                continue
        elif action != "click" or held is not None:
            continue
        wave = at // (2200 * scale)
        elapsed = (at / scale - wave * 2200) / 1000
        x, y, dx, dy, radius = waves[wave]
        target = reflect(x + elapsed * dx, 88, 872), reflect(y + elapsed * dy, 115, 460)
        first.setdefault(wave, (math.dist(target, point), radius))
        if math.dist(target, point) <= radius:
            hits.setdefault(wave, at - wave * 2200 * scale)
            accepted.setdefault(wave, index)
    m = ep["metrics"]
    same(attempts, m["attempts"], "tracking attempts")
    same(len(hits), m["correct"], "tracking hits")
    if len(hits) == 5:
        same(8800 * scale + hits[4], m["durationMs"], "Tracking finish")
    same(0, m["stale"], "Unexpected tracking interruption")
    require(list(hits.values()) == m["responseMs"] and not m["interruptMs"], "Tracking cue times differ")
    if starts is not None:
        starts.extend((i * 2200 * scale, accepted.get(i)) for i in range(5) if i * 2200 * scale <= m["durationMs"])
    return first


class TaskReplay:
    """Reconstruct non-tracking controls from their generator draws and hit boxes."""

    teams = ["Coral", "Delta", "Lunar", "Pine"]

    def __init__(self, task, seed, scale):
        self.task, self.scale = task, scale
        self.needed = TASKS[task][1]
        self.attempts = self.at = self.stale = self.level = 0
        self.credited = set()
        self.cues = [[0, None]]
        self.pointer = self.finished = None
        self.code = ""
        self.popup = self.answered = False
        self.previous = None
        rng = task_rng(seed, task)

        def pick(n):
            return math.floor(n * next(rng))

        def shuffle(items):
            items = list(items)
            for n in range(len(items), 1, -1):
                k = pick(n)
                items[n - 1], items[k] = items[k], items[n - 1]
            return items

        for _ in range(20):
            next(rng)
        # Only the index chosen inside each shuffled menu matters to hit testing.
        self.path = []
        for _ in range(3):
            shuffle(range(3))
            self.path.append(pick(3))
        self.files, self.folders = shuffle(range(3)), shuffle(range(3))
        popup_at = 950 + pick(750)
        pick(3)
        self.dismiss = shuffle(range(3)).index(0)
        self.buttons = shuffle(self.teams)
        self.routes = shuffle(self.teams)
        self.team = self.routes[0]
        self.pin = str(1000 + pick(9000))
        self.recipient = self.buttons.index(self.teams[pick(4)])
        self.shift = pick(65) - 32
        self.schedule = []
        if task == "popup":
            self.schedule = [(popup_at * scale, 0)]
        elif task == "redirect":
            self.schedule = [(3000 * scale, 1), (6000 * scale, 2)]

    def switch(self, dest):
        self.previous, self.team = self.team, dest
        self.answered = False

    def tick(self, ms):
        require(ms >= self.at, "Input times out of order")
        while self.schedule and self.schedule[0][0] <= ms:
            when, step = self.schedule.pop(0)
            self.cues.append([when, None])
            if self.task == "popup":
                self.popup = True
            else:
                dest = self.routes[step]
                self.switch(dest if dest != self.team else self.routes[step + 1])
        self.at = ms

    def attempt(self, valid=False, step=None):
        self.attempts += 1
        if valid:
            require(step not in self.credited, "Credited a duplicate")
            self.credited.add(step)
            cue = self.cues[-1]
            if cue[1] is None:
                cue[1] = self.at - cue[0]
            if len(self.credited) == self.needed:
                self.finished = self.at

    @staticmethod
    def inside(point, x, y, w, h=52):
        return x <= point[0] < x + w and y <= point[1] < y + h

    def drag(self, source, dest, start):
        for i, item in enumerate(self.files):
            if item in self.credited:
                continue
            if self.inside(source, 124 + self.shift, 161 + i * 104, 224, 66):
                j = self.folders.index(item)
                x = 610 + rounded(22 * math.sin(self.at / (660 * self.scale) + j * 2), 0)
                ok = self.at - start >= 80 and self.inside(dest, x, 155 + j * 104, 232, 78)
                self.attempt(ok, item)
                return
        self.attempt()

    def submit(self):
        self.attempt(self.code == self.pin and "focus" in self.credited, "submit")

    def click(self, point):
        def hit(x, y, w, h=52):
            return self.inside(point, x, y, w, h)

        if self.task == "menu":
            a, b, c = self.path
            x = 90 + 150 * a
            valid = [
                hit(x, 110, 136, 48),
                hit(x, 171 + 58 * b, 188),
                hit(x + 204, 171 + 58 * (b + c), 184),
            ][self.level]
            if not valid:
                self.level = 0
                self.attempt()
            else:
                if self.level not in self.credited:
                    self.attempt(True, self.level)
                self.level += 1
        elif self.task == "popup":
            if self.popup:
                correct = hit(194 + 194 * self.dismiss, 318, 184, 54)
                self.popup = not correct
                self.stale += int(not correct)
                self.attempt(correct, "dismiss")
            elif "prepare" not in self.credited and hit(263 + self.shift, 348, 202):
                self.attempt(True, "prepare")
            else:
                self.attempt({"prepare", "dismiss"} <= self.credited and hit(495 + self.shift, 348, 202), "save")
        elif self.task == "sequence":
            if not self.credited:
                self.attempt(hit(576 + self.shift, 188, 172), "new")
            elif len(self.credited) == 1:
                self.attempt(hit(176 + 155 * self.recipient, 258, 142, 58), "team")
            elif hit(548 + self.shift, 256, 178, 60):
                self.submit()
            else:
                self.attempt("focus" not in self.credited and hit(252 + self.shift, 256, 272, 60), "focus")
        elif self.task == "redirect":
            target = next((name for i, name in enumerate(self.buttons) if hit(92 + 198 * i, 238, 182, 100)), "")
            if not self.answered and target == self.team:
                self.answered = True
                self.attempt(True, len(self.cues))
            else:
                self.stale += int(not self.answered and target == self.previous)
                self.attempt()
        else:
            self.attempt()

    def key(self, event):
        key = event.get("key")
        if self.task == "menu" and key == "Escape":
            self.level = 0
        elif self.task != "sequence" or len(self.credited) < 2:
            self.attempt()
        elif key == "Tab" and "focus" not in self.credited:
            self.attempt(True, "focus")
        elif key == "Enter":
            self.submit()
        elif "focus" not in self.credited:
            self.attempt()
        elif key == "Backspace" and self.code:
            self.code = self.code[:-1]
        elif "text" in event:
            for digit in event["text"]:
                n = len(self.code)
                if n == 4:
                    self.attempt()
                    continue
                self.code += digit
                if digit != self.pin[n]:
                    self.attempt()
                elif n not in self.credited:
                    self.attempt(True, n)
        else:
            self.attempt()

    def deliver(self, event):
        require(self.finished is None, "Extra input after completion")
        self.tick(event["at"])
        data = event["input"]
        op = data["type"]
        if op in ("move", "stop"):
            return
        if op == "steer":
            require(self.task == "redirect" and data["team"] != self.team, "Invalid override")
            self.needed += int(self.answered)
            self.switch(data["team"])
            self.cues.append([self.at, None])
        elif op in ("text", "key"):
            self.key(data)
        elif op == "down":
            if self.pointer:
                self.attempt()
            self.pointer = ((data["x"], data["y"]), self.at)
        elif op == "up" and self.pointer:
            origin, start = self.pointer
            self.pointer = None
            dest = data["x"], data["y"]
            if self.task == "drag":
                self.drag(origin, dest, start)
            elif math.dist(origin, dest) <= 12:
                self.click(dest)
            else:
                self.attempt()
        elif op == "click" and not self.pointer:
            self.click((data["x"], data["y"]))
        else:
            self.attempt()

    def check(self, ep):
        metrics = ep["metrics"]
        accepted = {}
        for index, event in enumerate(ep["events"]):
            before = len(self.credited)
            self.deliver(event)
            if len(self.credited) > before:
                accepted.setdefault(len(self.cues) - 1, index)
        self.tick(metrics["durationMs"])
        same(self.finished, metrics["durationMs"] if metrics["success"] else None, "Finish time")
        same(self.attempts, metrics["attempts"], "Attempts")
        same(len(self.credited), metrics["correct"], "Credited steps")
        same(self.stale, metrics["stale"], "Stale clicks")
        delays = [t for _, t in self.cues if t is not None]
        interrupts = [t for _, t in self.cues[1:] if t is not None]
        require(delays == metrics["responseMs"], "Incorrect response timing")
        require(interrupts == metrics["interruptMs"], "Incorrect interruption timing")
        return [(t, accepted.get(i)) for i, (t, _) in enumerate(self.cues)]


def expand(actions, delay):
    """Translate batched commands into the earliest legal input offsets."""
    offset = delay if any(a["type"] != "wait" for a in actions) else 0
    events = []
    for action in actions:
        if action["type"] == "wait":
            offset += action["ms"]
        elif action["type"] == "drag":
            path = action["path"]
            duration = action.get("durationMs", 280)
            segments = len(path) - 1
            require(1 <= segments <= 63 and 80 <= duration <= 3000, "Drag limits")
            steps = math.ceil(duration / (32 * segments))
            events.append((offset, {"type": "down", **path[0]}))
            for k in range(segments):
                for j in range(1, steps + 1):
                    fraction = j / steps
                    t = offset + rounded(duration * (k + fraction) / segments, 0)
                    point = {axis: rounded(path[k][axis] + fraction * (path[k+1][axis] - path[k][axis]), 0)
                             for axis in ("x", "y")}
                    events.append((t, {"type": "move", **point}))
            offset += duration
            events.append((offset, {"type": "up", **path[-1]}))
        else:
            events.append((offset, action))
    return offset, events


def decisions(ep, deadline):
    """Independently bind each delivered action to a capture and return time."""
    events, calls, env, m = ep["events"], ep["calls"], ep["env"], ep["metrics"]
    reason, end = m["reason"], m["durationMs"]
    stop = reason in ("agent_error", "agent_stopped", "call_limit", "lost_focus", "cancelled")
    require((reason == "time_limit") == (end == deadline), "Deadline mismatch")
    require(len(events) <= 5000 and len(calls) <= env["callLimit"], "Input or decision limit")
    if reason == "input_limit":
        require(len(events) == 5000 and events[-1]["at"] == end, "Input limit reason")
    previous = 0
    indices = []
    for index, event in enumerate(events):
        at, action = event["at"], event["input"]
        require(previous <= at < deadline and at <= end, "Invalid input time")
        previous = at
        if "x" in action:
            require(0 <= action["x"] < 960 and 0 <= action["y"] < 540, "Point outside screen")
        if action["type"] == "stop":
            require(index == len(events) - 1 and at == end and action["reason"] == reason, "Invalid stop")
        elif action["type"] != "steer":
            indices.append(index)
    require(stop == bool(events and events[-1]["input"]["type"] == "stop"), "Wrong termination event")
    sources = [None] * len(events)
    fixed = env["clock"] == "virtual"
    kind = ep["agent"]["kind"]
    require(not fixed or kind == "vision", "Virtual external agent")
    require((kind in ("desktop", "human")) == (env["surface"] == "desktop"), "Surface mismatch")
    if env["surface"] == "desktop":
        require(not calls and env["delayMs"] == 0, "Desktop camera or latency claimed")
        return sources
    if reason in ("agent_error", "agent_stopped"):
        require(calls and not calls[-1]["actions"], "Missing unsuccessful decision")
    earliest = position = 0
    for i, call in enumerate(calls):
        capture, reply, actions = call["capturedAt"], call["returnedAt"], call["actions"]
        frames = call.get("frames", [capture])
        require(("frames" in call) == (kind == "stream"), "Camera kind mismatch")
        require(capture in frames and earliest <= frames[0] <= frames[-1] <= reply <= end, "Frame order")
        require(all(b - a >= env["intervalMs"] for a, b in zip(frames, frames[1:])), "Camera interval")
        if fixed:
            require(capture == reply == earliest, "Invalid virtual turn time")
        if not actions:
            require(i == len(calls) - 1 and reply == end and reason not in
                    ("completed", "call_limit", "input_limit"), "Invalid empty decision")
        if reason in ("completed", "input_limit"):
            require(position < len(indices), "Turn after terminal input")
        duration, planned = expand(actions, env["delayMs"])
        earliest = max(frames[-1] + env["intervalMs"], reply + duration)
        for offset, wanted in planned:
            due = reply + offset
            if position == len(indices):
                require(i == len(calls) - 1 and reason != "call_limit", "Undelivered plan before another turn")
                require(not fixed or due >= end, "Dropped virtual input")
                break
            index = indices[position]
            actual = events[index]
            require(wanted == actual["input"], "Delivered input differs from decision")
            require(actual["at"] >= due and (not fixed or actual["at"] == due), "Delivery timing mismatch")
            sources[index] = (capture, reply)
            position += 1
            earliest = max(earliest, actual["at"])
    require(position == len(indices), "Input without decision")
    if reason == "call_limit":
        require(len(calls) == env["callLimit"] and end >= earliest and
                (not fixed or earliest == end), "Decision limit reason")
    if reason == "time_limit" and fixed:
        require(earliest >= end, "Missing virtual turn")
    return sources


def attribute(ep, starts, sources):
    """Find the first opportunity to see each cue and the basis for its response."""
    captures = [t for c in ep["calls"] for t in c.get("frames", [c["capturedAt"]])]
    samples = []
    position = 0
    task = ep["settings"]["task"]
    for i, (start, index) in enumerate(starts):
        stop = starts[i + 1][0] if i + 1 < len(starts) else math.inf
        while position < len(captures) and captures[position] < start:
            position += 1
        lag = None
        if position < len(captures) and captures[position] < stop:
            lag = captures[position] - start
        kind, parts = "missing", None
        if index is not None:
            if sources[index] is None:
                require(ep["env"]["surface"] == "desktop", "Missing decision attribution")
                kind = "desktop"
            else:
                capture, reply = sources[index]
                if capture < start:
                    kind = "prior"
                else:
                    kind = "linked"
                    parts = capture - start, reply - capture, ep["events"][index]["at"] - reply
                    require(min(parts) >= 0, "Invalid response component")
        samples.append((task, task in ("popup", "redirect") and i > 0, lag, kind, parts))
    return samples


def check_timing(timing, samples, expected):
    lags = [s[2] for s in samples if s[2] is not None]
    connected = [s[4] for s in samples if s[4] is not None]
    counts = {
        "expected": expected, "observed": len(lags),
        "answered": sum(s[3] != "missing" for s in samples),
        "linked": len(connected), "prior": sum(s[3] == "prior" for s in samples),
        "desktop": sum(s[3] == "desktop" for s in samples),
        "firstCaptureP50": quantile(lags, 0.5), "firstCaptureP95": quantile(lags, 0.95),
    }
    for field, n in counts.items():
        same(n, timing[field], "Capture or response count " + field)
    for index, field in enumerate(("toFrameMean", "fromFrameMean", "deliveryMean", "linkedResponseMean")):
        times = [sum(c) if index == 3 else c[index] for c in connected]
        value = rounded(sum(times) / len(times)) if times else None
        same(value, timing[field], "Response time " + field)


def score_episode(ep):
    settings, m = ep["settings"], ep["metrics"]
    task, seed = settings["task"], settings["seed"]
    limit, needed, cues, interruptions = TASKS[task]
    scale = 5 if settings["pace"] == "extended" else 1
    limit *= scale
    require(0 <= m["durationMs"] <= limit, "Time outside course")
    manual = sum(ev["input"]["type"] == "steer" for ev in ep["events"])
    sources = decisions(ep, limit)
    if task == "tracking":
        starts = []
        replay_tracking(ep, scale, starts)
    else:
        replay = TaskReplay(task, seed, scale)
        starts = replay.check(ep)
        needed = replay.needed
        cues += manual
        interruptions += manual
    require(m["cueCount"] == cues and m["interruptionCount"] == interruptions, "Cue coverage")
    require((m["correct"] == needed) == m["success"] == (m["reason"] == "completed"), "Terminal state")
    require(m["correct"] <= m["attempts"], "Attempt count")
    progress = m["correct"] / needed
    accuracy = m["correct"] / m["attempts"] if m["attempts"] else 0
    same(rounded(accuracy, 6), m["accuracy"], "Accuracy")
    same(rounded(progress, 6), m["progress"], "Progress")
    gate = last_gate(task, seed) * scale
    speed = min(1, (limit - m["durationMs"]) / (limit - gate)) if m["success"] else 0

    def credit(values, count):
        require(len(values) <= count, "Too many responses")
        return sum(max(0, 1 - ms / (1500 * scale)) for ms in values) / count

    response = credit(m["responseMs"], cues)
    timing = 15 * response
    if interruptions:
        timing = 10 * response + 5 * credit(m["interruptMs"], interruptions)
    score = 50 * m["success"] + 15 * progress + 10 * accuracy * progress + 10 * speed + timing
    same(rounded(score), m["score"], f"{task}/{seed} score")
    for key in ("inputTokens", "outputTokens"):
        same(sum(c["usage"][key] for c in ep["calls"]), m["cost"][key], key)
    rates = [c["usage"]["usd"] for c in ep["calls"]]
    if rates:
        amount = None if None in rates else sum(rates)
        same(amount, m["cost"]["usd"], "API cost")
    else:
        same(0 if ep["agent"]["kind"] == "vision" else None, m["cost"]["usd"], "Cost with no decisions")
    rate = 1000 * m["correct"] / m["durationMs"] if m["durationMs"] else 0
    same(rounded(rate), m["actionsPerSecond"], "Execution speed")
    return attribute(ep, starts, sources)


def read_verified(file, sha256, timings=None):
    raw = file.read_bytes()
    if sha256 is not None:
        require(hashlib.sha256(raw).hexdigest() == sha256, f"Digest mismatch for {file.name}")
    data = json.loads(raw)
    if file.parent == ROOT:
        require(data.get("suite") == file.stem, "Unexpected suite label")
    require(data["protocol"] == "divebench/1.0", "Wrong protocol")
    require(0 < len(data["episodes"]) <= 5000, "Invalid episode count")
    for i, ep in enumerate(data["episodes"]):
        try:
            require(ep["protocol"] == data["protocol"], "Mixed protocol")
            samples = score_episode(ep)
            if timings is not None:
                timings[ep["agent"]["name"]].extend(samples)
        except (ValueError, KeyError, IndexError) as exc:
            raise ValueError(f"{file.name} episode {i + 1} {ep['settings']}: {exc}") from exc
    return data["episodes"]


def check_rank(row, cases, seeds, samples):
    metrics = [ep["metrics"] for ep in cases]
    summary = row["summary"]
    check_timing(row["timing"]["all"], samples, sum(m["cueCount"] for m in metrics))
    check_timing(row["timing"]["interruptions"], [s for s in samples if s[1]],
                 sum(m["interruptionCount"] for m in metrics))
    for item in row["tasks"]:
        subset = [s for s in samples if s[0] == item["task"]]
        check_timing(item["timing"]["all"], subset, item["cueCount"])
        check_timing(item["timing"]["interruptions"], [s for s in subset if s[1]], item["interruptionCount"])
    same(len(metrics), summary["count"], "Case count")
    same(sum(m["success"] for m in metrics), summary["completed"], "Completed")
    correct = sum(m["correct"] for m in metrics)
    attempts = sum(m["attempts"] for m in metrics)
    same(rounded(correct / attempts, 6) if attempts else 0, summary["accuracy"], "Overall accuracy")
    duration = sum(m["durationMs"] for m in metrics)
    same(duration, summary["durationMs"], "Overall duration")
    same(rounded(1000 * correct / duration) if duration else 0, summary["actionsPerSecond"], "Execution rate")
    same(quantile([m["durationMs"] for m in metrics if m["success"]], 0.5), summary["completionP50"], "Successful time")
    for key in ("inputTokens", "outputTokens", "usd"):
        amounts = [m["cost"][key] for m in metrics]
        total = None if None in amounts else sum(amounts)
        same(total, summary["cost"][key], "Total " + key)
    value = sum(m["score"] for m in metrics) / len(metrics)
    same(rounded(value), summary["score"], "Mean score", 0.00101)
    calls = [c for ep in cases for c in ep["calls"]]
    returned = [c for c in calls if c["actions"]]
    decision = [c["returnedAt"] - c.get("frames", [c["capturedAt"]])[0] for c in returned]
    age = [c["returnedAt"] - c["capturedAt"] for c in returned]
    same(quantile(decision, 0.5), summary["decisionP50"], "Decision median")
    same(quantile(decision, 0.95), summary["decisionP95"], "Decision p95")
    same(quantile(age, 0.5), summary["frameAgeP50"], "Frame age median")
    same(len(returned), summary["returned"], "Returned decisions")
    same(len(calls), summary["callCount"], "Calls")
    same(sum(len(c.get("frames", [0])) for c in calls), summary["frameCount"], "Frames")
    same(sum(m["stale"] for m in metrics), summary["stale"], "Stale actions")
    for key, prefix in [("responseMs", "response"), ("interruptMs", "interrupt")]:
        samples = [t for m in metrics for t in m[key]]
        same(len(samples), summary["responded" if key == "responseMs" else "interrupted"], "Coverage")
        same(quantile(samples, 0.5), summary[prefix + "P50"], prefix)
        same(quantile(samples, 0.95), summary[prefix + "P95"], prefix)
    blocks = [
        sum(e["metrics"]["score"] for e in cases if e["settings"]["seed"] == s) / len(TASKS)
        for s in seeds
    ]
    for actual, published in zip(bounds(blocks), row["ci95"], strict=True):
        same(actual, published, "Bootstrap interval", 0.00101)


def check_changes(folder=ROOT / "interrupt", restart=False):
    study = json.loads((folder / "index.json").read_text("utf-8"))
    prefix, size = ("restart", 12) if restart else ("test", 6)
    seeds = [int.from_bytes(hashlib.sha256(f"DiveBench-v1-{prefix}-{i}".encode()).digest()[:4], "big") % 10000
             for i in range(size)]
    require(seeds == study["seeds"], "Unexpected intervention seeds")
    if restart:
        require([p["model"]["key"] for p in study["points"]] == ["owl", "venus", "qwen"], "Unexpected model list")
    else:
        require([p["offset"] for p in study["points"]] == [40, 120, 200, 280], "Unexpected intervention schedule")
    n = 0
    for point in study["points"]:
        offset = 400 if restart else int(point["offset"])
        key = point["model"]["key"] if restart else offset
        episodes = read_verified(folder / f"{key}.json", point["sha256"])
        hit = {}
        require(len(episodes) == 2 * len(seeds), "Incomplete intervention set")
        rows = point["policies" if restart else "readers"]
        names = ([point["model"]["name"] + " " + mode for mode in ("finish", "restart")] if restart
                 else ["First frame", "Latest frame"])
        require([r["name"] for r in rows] == names, "Mismatched intervention policies")
        if restart:
            order = [(s, names[(i + j) % 2]) for i, s in enumerate(seeds) for j in (0, 1)]
            actual = [(ep["settings"]["seed"], ep["agent"]["name"]) for ep in episodes]
            require(actual == order, "Restart order mismatch")
        for row in rows:
            name = row["name"]
            group = [ep for ep in episodes if ep["agent"]["name"] == name]
            require(sorted(seeds) == sorted(ep["settings"]["seed"] for ep in group), "Unpaired changes")
            counts = defaultdict(int)
            arrivals, responses = [], []
            for ep in group:
                seed = ep["settings"]["seed"]
                replay = TaskReplay("redirect", seed, 1)
                old = replay.team
                i = (replay.teams.index(old) + 1 + seed % 3) % 4
                new = replay.teams[i]
                target = "none"
                chosen = False
                changed = None
                for event in ep["events"]:
                    data = event["input"]
                    if data["type"] == "steer":
                        require(changed is None and data["team"] == new, "Wrong intervention")
                        changed = event["at"]
                        require(offset <= changed < 3000, "Wrong change time")
                    if changed is not None and data["type"] == "click" and event["at"] < 3000 and not chosen:
                        chosen = True
                        target = "other"
                        for index, team in enumerate(replay.buttons):
                            if replay.inside((data["x"], data["y"]), 92 + 198 * index, 238, 182, 100):
                                target = "current" if team == new else "previous" if team == old else "other"
                    replay.deliver(event)
                require(changed is not None, "Intervention absent")
                arrivals.append(changed)
                if restart:
                    counts["calls"] += len(ep["calls"])
                    counts["completed"] += int(ep["metrics"]["success"])
                    counts["errors"] += int(ep["metrics"]["reason"] == "agent_error")
                    for call in ep["calls"]:
                        start, frame = call["frames"][0], call["capturedAt"]
                        if start == frame:
                            continue
                        require(name == names[1] and frame == call["frames"][-1], "Unexpected restart")
                        require(any(start <= at <= frame for at in (changed, 3000, 6000)), "Missing new instruction")
                        require(call["actions"] == [{"type": "wait", "ms": 1}], "Missing restart marker")
                        require(call["usage"] == {"inputTokens": 0, "outputTokens": 0, "usd": 0}, "Restart usage")
                        counts["restarts"] += 1
                first = ep["calls"][0]
                counts["inFlight"] += int(first["frames"][0] <= changed < first["returnedAt"])
                if replay.cues[1][1] is not None:
                    responses.append(replay.cues[1][1])
                counts[target] += 1
                hit[name, seed] = int(target == "current")
            for attr in ("current", "previous", "other", "inFlight"):
                same(counts[attr], row[attr], attr)
            same(len(group), row["count"], "Intervention count")
            if restart:
                for attr in ("calls", "completed", "errors", "restarts"):
                    same(counts[attr], row[attr], attr)
            same(counts["none"], row["missing"], "Unanswered first click")
            same(len(responses), row["answered"], "Answered interventions")
            same(quantile(responses, 0.5), row["responseP50"], "Operator response")
            same(quantile(arrivals, 0.5), row["atP50"], "Operator arrival")
        delta = [hit[names[1], s] - hit[names[0], s] for s in seeds]
        same(rounded(sum(delta) / len(delta), 6), point["difference"], "Change contrast")
        for actual, expected in zip(bounds(delta), point["ci95"], strict=True):
            same(actual, expected, "Change interval")
        n += len(episodes)
    print(folder.name, n, "episodes verified")
    return n


def check_menu_study():
    folder = ROOT / "menu"
    study = json.loads((folder / "index.json").read_text("utf-8"))
    seeds = [int.from_bytes(hashlib.sha256(f"DiveBench-v1-menu-{i}".encode()).digest()[:4], "big") % 10000 for i in range(12)]
    require(seeds == study["seeds"], "Unexpected menu seeds")
    keys = [point["model"]["key"] for point in study["points"]]
    require(keys == ["owl", "venus", "qwen"], "Incomplete menu model list")
    n = 0
    for point in study["points"]:
        key = point["model"]["key"]
        episodes = read_verified(folder / f"{key}.json", point["sha256"])
        require(len(episodes) == 2 * len(seeds), "Incomplete menu pair")
        flags = {}
        for i, row in enumerate(point["conditions"]):
            masked = bool(i)
            require(row["masked"] == masked, "Unexpected menu treatment")
            cases = [ep for ep in episodes if ep["agent"]["name"] == row["name"]]
            require(sorted(seeds) == sorted(ep["settings"]["seed"] for ep in cases), "Menu seed mismatch")
            counts = defaultdict(int)
            for ep in cases:
                require(ep["settings"]["task"] == "menu" and ep["settings"]["pace"] == "standard", "Wrong menu task")
                require(ep["agent"].get("view") == ("instruction-mask-v1" if masked else None), "Wrong treatment")
                seed = ep["settings"]["seed"]
                clicks = [ev["input"] for ev in ep["events"] if ev["input"]["type"] == "click"]
                m = ep["metrics"]
                counts["clicks"] += len(clicks)
                counts["header"] += sum(c["y"] < 56 for c in clicks)
                counts["firstHeader"] += int(bool(clicks) and clicks[0]["y"] < 56)
                counts["completed"] += int(m["success"])
                counts["opened"] += int(m["correct"] > 0)
                counts["errors"] += int(m["reason"] == "agent_error")
                flags[seed, masked] = (int(m["success"]), int(m["correct"] > 0))
            for name, value in counts.items():
                same(value, row[name], "Menu " + name)
        for i, metric in enumerate(("completion", "opening")):
            delta = [flags[s, True][i] - flags[s, False][i] for s in sorted(seeds)]
            same(rounded(sum(delta) / len(delta), 6), point[metric]["difference"], "Menu " + metric)
            for actual, expected in zip(bounds(delta), point[metric]["ci95"], strict=True):
                same(actual, expected, "Menu interval", 0.00101)
        n += len(episodes)
    print("menu study", n, "episodes verified")
    return n


def check_desktop():
    folder = Path(__file__).resolve().parent / "desktop"
    manifest = json.loads((folder / "index.json").read_text("utf-8"))
    episodes = read_verified(folder / "holdout.json", manifest["sha256"])
    seeds = [int(hashlib.sha256(f"DiveBench-v1-desktop-{i}".encode()).hexdigest()[:8], 16) % 10000 for i in range(6)]
    require(len(episodes) == len(seeds) * len(TASKS) * 2, "Incomplete desktop study")
    paired = []
    for row, name in zip(manifest["policies"], ("Playwright Vector", "Playwright Pixel"), strict=True):
        require(row["name"] == name, "Unexpected desktop policy")
        group = [e for e in episodes if e["agent"]["name"] == name]
        expected = [(s, t) for s in seeds for t in TASKS]
        actual = [(e["settings"]["seed"], e["settings"]["task"]) for e in group]
        require(actual == expected, "Wrong desktop seed or task")
        trials = [e for e in group if e["settings"]["task"] == "tracking"]
        first = [replay_tracking(e, 1) for e in trials]
        errors = [d for points in first for d, _ in points.values()]
        flags = [sum(d <= r for d, r in points.values()) for points in first]
        hits = [e["metrics"]["correct"] for e in trials]
        paired.append({"first": flags, "hits": hits})
        checks = {
            "count": len(group), "targets": 5 * len(seeds), "observed": len(errors), "hits": sum(hits),
            "firstHits": sum(flags), "medianPx": quantile(errors, 0.5),
            "completed": sum(e["metrics"]["success"] for e in group),
            "attempts": sum(e["metrics"]["attempts"] for e in trials),
            "score": rounded(sum(e["metrics"]["score"] for e in group) / len(group)),
        }
        for field, number in checks.items():
            same(number, row[field], "Desktop " + field)
    for key in ("first", "hits"):
        delta = [(a - b) / 5 for a, b in zip(paired[0][key], paired[1][key], strict=True)]
        same(rounded(sum(delta) / len(delta)), manifest[key]["difference"], "Desktop paired " + key)
        for actual, expected in zip(bounds(delta), manifest[key]["ci95"], strict=True):
            same(actual, expected, "Desktop interval", 0.00101)
    single = json.loads((folder / "session-summary.json").read_text("utf-8"))
    runs = read_verified(folder / "session.json", single["sha256"])
    require(single["agent"]["name"] == "Playwright Vector single session", "Wrong session policy")
    require(all(ep["agent"] == single["agent"] and ep["env"] == episodes[0]["env"] for ep in runs), "Wrong session setup")
    cases = [(e["settings"]["seed"], e["settings"]["task"], e["settings"]["pace"]) for e in runs]
    require(cases == [(s, t, "standard") for s in seeds for t in TASKS], "Wrong session plan")
    metrics = [e["metrics"] for e in runs]
    attempts = sum(m["attempts"] for m in metrics)
    correct = sum(m["correct"] for m in metrics)
    interrupted = [ms for m in metrics for ms in m["interruptMs"]]
    checks = {
        "count": len(runs), "completed": sum(m["success"] for m in metrics),
        "correct": correct, "attempts": attempts, "accuracy": rounded(correct / attempts, 6) if attempts else 0,
        "interrupted": len(interrupted), "interruptP50": quantile(interrupted, 0.5),
        "score": rounded(sum(m["score"] for m in metrics) / len(metrics)),
    }
    for key, value in checks.items():
        same(value, single["summary"][key], "Single desktop session " + key)
    print("desktop", len(episodes), "paired and", len(runs), "single-session episodes verified")
    return len(episodes) + len(runs)


def audit_files(files):
    total = 0
    for path in files:
        n = len(read_verified(path, None))
        print(path.name, n, "episodes verified")
        total += n
    return total


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="*", help="Audit specific local episode files instead of the release.")
    options = parser.parse_args()
    if options.files:
        print("Total episodes checked", audit_files(options.files))
        return
    manifest = json.loads((ROOT / "board.json").read_text("utf-8"))
    n = 0
    require({t["id"] for t in manifest["tracks"]} == {"realtime", "json", "extended", "stream", "reference"}, "Missing public track")
    for track in manifest["tracks"]:
        require(re.fullmatch(r"[-a-z0-9]+\.json", track["file"]), "Invalid file")
        timings = defaultdict(list)
        episodes = read_verified(ROOT / track["file"], track["sha256"], timings)
        require(len(episodes) == track["count"], "Wrong track count")
        names = defaultdict(list)
        for ep in episodes:
            require(ep["env"] == track["env"], "Mixed environment")
            require(ep["settings"]["pace"] == track["pace"], "Mixed pace")
            names[ep["agent"]["name"]].append(ep)
        seeds = track["seeds"]
        grid = {(task, s) for task in TASKS for s in seeds}
        for row in track["rows"]:
            cases = names.pop(row["agent"]["name"])
            observed = {(e["settings"]["task"], e["settings"]["seed"]) for e in cases}
            require(grid == observed and len(grid) == len(cases), "Unpaired cases")
            check_rank(row, cases, seeds, timings[row["agent"]["name"]])
        require(not names, "Unranked agent")
        print(track["id"], len(episodes), "episodes verified")
        n += len(episodes)

    lab = ROOT / "latency"
    study = json.loads((lab / "index.json").read_text("utf-8"))
    for point in study["points"]:
        ms = int(point["delayMs"])
        episodes = read_verified(lab / f"{ms}.json", point["sha256"])
        for policy in point["policies"]:
            group = [e for e in episodes if e["agent"]["name"] == policy["name"]]
            same(sum(e["metrics"]["correct"] for e in group), policy["correct"], "Lab hits")
            same(sum(e["metrics"]["success"] for e in group), policy["completed"], "Lab tasks")
        n += len(episodes)
    n += check_changes()
    n += check_changes(ROOT / "interrupt-repeat")
    n += check_changes(ROOT / "restart", restart=True)
    n += check_menu_study()
    n += check_desktop()
    print(f"Independent replay and scoring audit passed for {n} episodes")


if __name__ == "__main__":
    main()
