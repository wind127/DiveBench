"""A local, screenshot-only agent for DiveBench's moving-target task.

Install Pillow, run this file, then use examples/http.json with the CLI.
"""
import base64
import io
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image, ImageChops


def decide(frame):
    action = {"type": "wait", "ms": 80}
    if "glowing target" in frame["instruction"]:
        buf = base64.b64decode(frame["image"].split(",", 1)[1], validate=True)
        with Image.open(io.BytesIO(buf)) as image:
            if image.size != (960, 540):
                raise ValueError("Unexpected screen")
            pixels = image.crop((0, 60, 960, 540)).convert("RGB")
            mask = ImageChops.difference(pixels, Image.new("RGB", pixels.size, "#ffdc51"))
            r, g, b = mask.split()
            match = ImageChops.lighter(r, ImageChops.lighter(g, b)).point([255] + [0] * 255)
            box = match.getbbox()
            if box:
                x1, y1, x2, y2 = box
                action = {"type": "click", "x": (x1 + x2) // 2, "y": (y1 + y2) // 2 + 60}
    return {"actions": [action], "usage": {"inputTokens": 0, "outputTokens": 0, "usd": 0}}


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if self.path != "/act" or not 0 < size < 3_100_000:
                raise ValueError("Invalid request")
            result = decide(json.loads(self.rfile.read(size)))
            body = json.dumps(result).encode()
        except (ValueError, KeyError, IndexError, TypeError, OSError):
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    print("DiveBench example on http://127.0.0.1:17630/act", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 17630), Handler).serve_forever()
