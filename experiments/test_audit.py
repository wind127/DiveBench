"""Negative controls for the standard-library verifier. Run as a script."""
from copy import deepcopy
import json
from pathlib import Path
import runpy
import unittest


HERE = Path(__file__).resolve().parent
AUDIT = runpy.run_path(str(HERE / "audit.py"))
ROOT = AUDIT["ROOT"]


def first(file, task):
    group = json.loads((ROOT / file).read_text("utf-8"))
    return next(e for e in group["episodes"] if e["settings"]["task"] == task)


class EvidenceChecks(unittest.TestCase):
    def test_moving_one_delivered_point_is_detected_even_when_it_still_hits(self):
        ep = first("reference.json", "tracking")
        AUDIT["score_episode"](ep)
        shot = next(e for e in ep["events"] if e["input"]["type"] == "click")
        shot["input"]["x"] += 1
        with self.assertRaisesRegex(ValueError, "differs from decision"):
            AUDIT["score_episode"](ep)

    def test_drag_interpolation_and_minimum_delivery_time(self):
        ep = first("reference.json", "drag")
        AUDIT["score_episode"](ep)
        move = next(e for e in ep["events"] if e["input"]["type"] == "move")
        move["at"] -= 1
        with self.assertRaisesRegex(ValueError, "Delivery timing"):
            AUDIT["score_episode"](ep)

    def test_streaming_frame_must_belong_to_the_current_turn(self):
        ep = first("stream.json", "redirect")
        AUDIT["score_episode"](ep)
        call = ep["calls"][0]
        call["capturedAt"] = call["frames"][0] + 1
        with self.assertRaisesRegex(ValueError, "Frame order"):
            AUDIT["score_episode"](ep)

    def test_invented_interruptions_and_costs(self):
        ep = first("reference.json", "popup")
        AUDIT["score_episode"](ep)
        copy = deepcopy(ep)
        copy["metrics"]["interruptMs"].append(1)
        with self.assertRaisesRegex(ValueError, "interruption timing"):
            AUDIT["score_episode"](copy)
        ep["metrics"]["cost"]["inputTokens"] += 1
        with self.assertRaisesRegex(ValueError, "inputTokens"):
            AUDIT["score_episode"](ep)

    def test_response_attribution_recomputed_from_inputs(self):
        ep = first("reference.json", "redirect")
        samples = AUDIT["score_episode"](ep)
        linked = [s for s in samples if s[3] == "linked"]
        self.assertTrue(linked)
        self.assertTrue(all(parts[1] == 0 and parts[2] == 200 for *_, parts in linked))
        self.assertEqual([sum(s[4]) for s in linked], ep["metrics"]["responseMs"])


if __name__ == "__main__":
    unittest.main()
