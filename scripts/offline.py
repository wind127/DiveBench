"""Build a portable archive from a clean Git revision and its tested production site.

Run after npm run check. Use --verify PATH to check a downloaded ZIP without
installing Node or unpacking it. Python 3.10+, standard library only.
"""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
from subprocess import check_output
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "RELEASE.json"


def git(*args):
    return check_output(["git", *args], cwd=ROOT)


def digest(data):
    return sha256(data).hexdigest()


def safe(name):
    path = PurePosixPath(name)
    return (path.parts and not path.is_absolute() and ".." not in path.parts
            and path.as_posix() == name and not any(c in name for c in "\\:\n\r"))


def verify(path):
    with ZipFile(path) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names) or not all(map(safe, names)):
            raise ValueError("Unexpected archive paths")
        top = {name.split("/", 1)[0] for name in names}
        if len(top) != 1:
            raise ValueError("Expected one release directory")
        prefix = top.pop() + "/"
        info = json.loads(archive.read(prefix + MANIFEST))
        expected = {prefix + p for p in info["sha256"]} | {prefix + MANIFEST}
        if set(names) != expected:
            raise ValueError("Archive members differ from the release manifest")
        for name, checksum in info["sha256"].items():
            if digest(archive.read(prefix + name)) != checksum:
                raise ValueError("Wrong digest for " + name)
        if not {"public/data/board.json", "dist/index.html", "experiments/audit.py", "LICENSE"} <= info["sha256"].keys():
            raise ValueError("Incomplete release")
        print("Verified", len(names), "files from", info["revision"])
    return info


def files():
    # Only committed source files are eligible. Ignore local models, credentials and checkpoints.
    if git("status", "--porcelain", "--untracked-files=no").strip():
        raise ValueError("Use a clean checkout of the release revision")
    with ZipFile(BytesIO(git("archive", "--format=zip", "HEAD"))) as archive:
        result = {name: archive.read(name) for name in archive.namelist() if not name.endswith("/")}
    if not all(map(safe, result)) or any(p.startswith("dist/") for p in result):
        raise ValueError("Unexpected source paths")
    root = ROOT / "dist"
    if not (root / "index.html").is_file():
        raise ValueError("Build and test the site first")
    for name, data in list(result.items()):
        if name.startswith("public/"):
            target = name.removeprefix("public/")
            if (root / target).read_bytes() != data:
                raise ValueError("Published data does not match Git for " + name)
            result["dist/" + target] = data
    # Restrict additional build output to Vite's hashed assets reachable from index.html.
    generated = {"index.html": (root / "index.html").read_bytes()}
    assets = sorted((root / "assets").iterdir())
    for path in assets:
        if path.is_symlink() or not re.fullmatch(r"[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(js|css|woff2|json)", path.name):
            raise ValueError("Unexpected generated asset " + path.name)
        generated["assets/" + path.name] = path.read_bytes()
    reachable = {"index.html"}
    pending = ["index.html"]
    while pending:
        current = pending.pop()
        if not current.endswith((".html", ".js", ".css")):
            continue
        for name in generated.keys() - reachable:
            if name.split("/")[-1].encode() in generated[current]:
                reachable.add(name)
                pending.append(name)
    if reachable != generated.keys():
        raise ValueError("Unreferenced files in dist/assets")
    result.update({"dist/" + k: v for k, v in generated.items()})
    return result


def build(folder):
    source = files()
    version = json.loads(source["package.json"])["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?", version):
        raise ValueError("Invalid release version")
    base = "DiveBench-v" + version
    path = folder / (base + "-offline.zip")
    sums = folder / "SHA256SUMS"
    if path.exists() or sums.exists():
        raise ValueError("Use a new output directory")
    revision = git("rev-parse", "HEAD").decode().strip()
    date = datetime.fromtimestamp(int(git("show", "-s", "--format=%ct", "HEAD")), timezone.utc)
    contents = {"revision": revision, "version": version,
                "sha256": {key: digest(source[key]) for key in sorted(source)}}
    source[MANIFEST] = (json.dumps(contents, indent=2) + "\n").encode()
    folder.mkdir(parents=True, exist_ok=True)
    with ZipFile(path, "x", compression=ZIP_DEFLATED) as archive:
        for name in sorted(source):
            item = ZipInfo(base + "/" + name, date.timetuple()[:6])
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            archive.writestr(item, source[name], compress_type=ZIP_DEFLATED, compresslevel=9)
    if verify(path) != contents:
        raise ValueError("Archive metadata changed")
    with sums.open("x", encoding="ascii", newline="\n") as output:
        output.write(digest(path.read_bytes()) + "  " + path.name + "\n")
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "runs" / "release")
    options = parser.parse_args()
    if options.verify:
        verify(options.verify)
    else:
        build(options.out)
