"""Check the exact input files used for the published experiments.

Downloads are opt-in. Uses only the Python standard library.
"""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            sha.update(chunk)
    return sha.hexdigest()


def ensure_file(path, expected, url, fetch):
    if not path.exists():
        if not fetch:
            raise SystemExit(f"Missing {path}. Use --fetch or provide {url}")
        path.parent.mkdir(exist_ok=True, parents=True)
        part = path.with_suffix(path.suffix + ".partial")
        print(f"Fetching {path.name}", flush=True)
        with urlopen(url, timeout=120) as response, part.open("xb") as target:
            for block in iter(lambda: response.read(1 << 20), b""):
                target.write(block)
        if digest(part) != expected:
            raise SystemExit(f"SHA-256 mismatch on {part}")
        if path.exists():
            raise SystemExit(f"Destination appeared during download: {path}")
        part.rename(path)
    elif digest(path) != expected:
        raise SystemExit(f"SHA-256 mismatch on {path}")
    print(f"{expected}  {path.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--fetch", action="store_true")
    data = json.loads(Path(__file__).with_name("models.json").read_text("utf-8"))
    parser.add_argument("--model", choices=[m["alias"] for m in data["models"]])
    args = parser.parse_args()
    for model in data["models"]:
        if args.model and args.model != model["alias"]:
            continue
        root = f'https://huggingface.co/{model["conversion"]}/resolve/{model["revision"]}'
        for key in ("weights", "projector"):
            filename = model[key]
            ensure_file(
                args.folder / filename,
                model[key + "Sha256"],
                f"{root}/{filename}",
                args.fetch,
            )


if __name__ == "__main__":
    main()
