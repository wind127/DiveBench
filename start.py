"""Launch the prebuilt DiveBench site from the offline release using Python 3.10+."""
from argparse import ArgumentParser
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from urllib.request import build_opener, ProxyHandler
import webbrowser


DIST = Path(__file__).resolve().parent / "dist"


class Static(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)

    def log_request(self, *args):
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def guess_type(self, path):
        # Some Windows registries have a text/plain mapping for .js.
        return {".js": "text/javascript", ".css": "text/css", ".json": "application/json",
                ".svg": "image/svg+xml", ".woff2": "font/woff2"}.get(
                    Path(path).suffix, super().guess_type(path))


def check(url):
    opener = build_opener(ProxyHandler({}))

    def read(name):
        with opener.open(url + name, timeout=10) as response:
            return response.read()

    if b"DiveBench" not in read(""):
        raise ValueError("The offline homepage could not be loaded.")
    tracks = json.loads(read("data/board.json"))["tracks"]
    if not tracks:
        raise ValueError("No leaderboard tracks found.")
    for row in tracks:
        if sha256(read("data/" + row["file"])).hexdigest() != row["sha256"]:
            raise ValueError("Mismatched leaderboard data for " + row["id"])
    print("Verified the homepage and", len(tracks), "leaderboard file hashes.", flush=True)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--no-open", action="store_true", help="Skip opening the browser")
    parser.add_argument("--check", action="store_true", help="Test the site and exit")
    args = parser.parse_args()
    if not (DIST / "index.html").is_file():
        sys.exit("Missing dist/index.html. Extract the offline ZIP or run npm start in a source checkout.")
    handler = partial(Static, directory=str(DIST))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        url = "http://127.0.0.1:" + str(server.server_port) + "/"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            check(url)
            if args.check:
                return
            print("DiveBench is ready at", url, "\nPress Ctrl+C to stop.", flush=True)
            if not args.no_open:
                webbrowser.open(url)
            while worker.is_alive():
                worker.join(0.5)
        except KeyboardInterrupt:
            pass
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
