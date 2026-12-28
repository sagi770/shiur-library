"""Where everything is, and the list of recordings (content/catalog.json)."""
import json
import os
from pathlib import Path

ROOT = Path(os.environ.get("SHIUR_LIBRARY") or Path(__file__).resolve().parent.parent)
CONTENT, WORK = ROOT / "content", ROOT / "work"
RECORDINGS, TEXTS, HINTS, INCOMING = WORK / "recordings", WORK / "transcripts", WORK / "hints", WORK / "incoming"
CATALOG, SOURCES = CONTENT / "catalog.json", WORK / "sources.json"


def config():
    return json.loads((ROOT / "library.json").read_text(encoding="utf-8"))


def read(path, otherwise):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else otherwise


def write(path, text):
    """The old file stays whole until the new one is."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_text(text, encoding="utf-8")
    part.replace(path)


def catalog():
    return read(CATALOG, [])


def write_catalog(entries):
    """One recording in a line, so that a change is easy to see."""
    entries = sorted(entries, key=lambda e: (e["date"] or "9999", e["id"]))
    for e in entries:  # 120 and not 120.0, as the other half of the project writes it
        e["seconds"] = int(e["seconds"]) if e["seconds"] == int(e["seconds"]) else e["seconds"]
    lines = ",\n".join(" " + json.dumps(e, ensure_ascii=False) for e in entries)
    write(CATALOG, f"[\n{lines}\n]\n" if entries else "[]\n")


def recording(key):
    """The file of a recording on this computer, if it is here."""
    return next((p for p in sorted(RECORDINGS.glob(f"{key}.*")) if p.suffix != ".part"), None)


def clock(seconds):
    s = int(seconds)
    return f"{s // 3600}:{s // 60 % 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60}:{s % 60:02}"
