"""Brings recordings into the library. They are copied to work/recordings/, which git ignores.

  npm run import -- <place> [<place> ...]
  npm run import                              the same places as last time: only what is new comes in

A place is a link to a Google Drive folder that everyone with the link can open, a ZIP file (from Drive, or a WhatsApp chat that was
exported with its media), or a folder on this computer.

  --min-minutes N    leave out shorter recordings (default 5: a WhatsApp group is full of short voice messages)
  --series NAME      the name of the series they belong to (default: the folder they are in)
  --dry-run          show what would come in, and change nothing
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import dates, drive, library, whatsapp

SOUND = {".m4a", ".mp3", ".ogg", ".opus", ".oga", ".aac", ".wav", ".flac", ".wma", ".amr", ".3gp", ".aiff", ".aif", ".caf", ".mp4", ".mov", ".m4v", ".mkv", ".webm", ".mpga", ".mpeg"}
JUNK = re.compile(r"(^|/)(__MACOSX/|\._|\.)")
STARTS = {b"OggS": ".ogg", b"ID3": ".mp3", b"fLaC": ".flac", b"#!AMR": ".amr", b"caff": ".caf", b"\x1aE\xdf\xa3": ".webm"}
# of this run: the files on Drive that were downloaded and aren't one recording ("zip" or "other"), those that were downloaded before, and the
# kinds of all the files that aren't recordings
OPENED, KNOWN, OTHER = {}, [], []


@dataclass
class Found:
    """A recording in one of the places, before it is copied."""
    name: str  # of the file, with its extension
    folders: tuple
    save: Callable[[Path], None]
    changed: date | None = None
    source: str = ""  # how to know it again next time without downloading it
    sent: datetime | None = None
    hint: str = ""
    row: dict = field(default_factory=dict)

    @property
    def stem(self):
        return re.sub(r"\s+", " ", re.sub(r"[\u200e\u200f\u202a-\u202e]", "", Path(self.name).stem).replace("_", " ")).strip()

    @property
    def suffix(self):
        return Path(self.name).suffix.lower()


def tool(name):
    if path := shutil.which(name):
        return path
    sys.exit(f"{name} is missing. Install ffmpeg: `brew install ffmpeg` on a Mac, `winget install ffmpeg` on Windows, `sudo apt install ffmpeg` on Ubuntu.")


# ---- the places


def extension(name):
    """The extension of a file. "שיעור 12.5" doesn't have one."""
    suffix = Path(name).suffix.lower()
    return suffix if re.fullmatch(r"\.[a-z0-9]*[a-z][a-z0-9]*", suffix) else ""


def by_content(head):
    """The extension that a recording should have, by its first bytes."""
    for start, suffix in STARTS.items():
        if head.startswith(start):
            return suffix
    if head[4:8] == b"ftyp":
        return ".m4a"
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return ".wav"
    if len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0:
        return ".mp3" if head[1] & 0x06 else ".aac"
    return ""


def recording_name(name, start):
    """The name of a recording, or None for another file. Recordings that were uploaded from a phone often have no extension, and `start()`
    gives the first bytes of the file, which tell what it is."""
    suffix = extension(name)
    if not suffix:
        suffix = by_content(start())
        name += suffix
    if suffix in SOUND:
        return name
    OTHER.append(suffix or "no extension")


def start_of(path):
    with open(path, "rb") as f:
        return f.read(16)


def real_name(info):
    """Old ZIP programs write Hebrew names without saying in which code."""
    if info.flag_bits & 0x800:
        return info.filename
    raw = info.filename.encode("cp437", "replace")
    for code in ("utf-8", "cp862"):
        try:
            text = raw.decode(code)
        except UnicodeDecodeError:
            continue
        if code == "utf-8" or re.search("[א-ת]", text):
            return text
    return info.filename


def fits(info):
    """A ZIP of a few megabytes can hold a file that fills the whole disk. Recordings hardly get smaller in a ZIP, and a chat at most ten times."""
    if info.file_size > 100 * info.compress_size + (1 << 20):
        raise zipfile.BadZipFile(f"it opens to {info.file_size >> 20:,} MB from {info.compress_size >> 10:,} KB, and nothing real is like that")
    return info


def in_zip(path):
    archive = zipfile.ZipFile(path)
    files = {real_name(i): i for i in archive.infolist() if not i.is_dir()}
    names = [n for n in files if not JUNK.search(n)]
    chat = whatsapp.is_chat(names)

    def start(name):
        with archive.open(files[name]) as f:
            return f.read(16)

    sounds = {n: known for n in names if n != chat and (known := recording_name(n.split("/")[-1], lambda n=n: start(n)))}
    messages, where = [], {}
    if chat:
        with archive.open(fits(files[chat])) as text:
            messages = whatsapp.read_chat(text.read().decode("utf-8", "replace"))
        where = whatsapp.find_recordings(messages, list(sounds))
    tops = {n.split("/")[0] for n in names if "/" in n}
    skip = 1 if len(tops) == 1 and all("/" in n for n in names) else 0  # the folder that was zipped is no series
    for name, known in sounds.items():
        info, at = files[name], where.get(name)

        def save(target, info=info):
            with zipfile.ZipFile(path) as z, z.open(fits(info)) as source, open(target, "wb") as out:
                shutil.copyfileobj(source, out, 1 << 22)

        parts = name.split("/")
        try:
            changed = date(*info.date_time[:3])
        except ValueError:
            changed = None
        yield Found(known, () if chat else tuple(parts[skip:-1]), save, changed,
                    sent=messages[at]["time"] if at is not None else None,
                    hint=whatsapp.hint(messages, at, set(where.values())) if at is not None else "")


def in_folder(root):
    for path in sorted(root.rglob("*")):
        parts = path.relative_to(root).parts
        if not path.is_file() or any(p.startswith(".") for p in parts) or library.WORK in path.parents:
            continue
        if path.suffix.lower() == ".zip":
            yield from in_zip(path)
        elif name := recording_name(path.name, lambda path=path: start_of(path)):

            def save(target, path=path):
                try:
                    os.link(path, target)  # no second copy, where both are on one disk
                except OSError:
                    shutil.copyfile(path, target)

            yield Found(name, parts[:-1], save, date.fromtimestamp(path.stat().st_mtime))


def in_drive(link, seen):
    folder = drive.folder_id(link)
    files = list(drive.list_folder(*folder)) if folder else [{"id": drive.file_id(link)[0], "name": "", "key": drive.file_id(link)[1], "path": (), "doc": False}]
    if folder:
        print(f"{len(files)} files in the Drive folder. If you see more of them in Drive, download it as ZIP files and import those.", flush=True)
    for i, file in enumerate(files, 1):
        suffix = extension(file["name"])
        source = f"drive:{file['id']}"
        if seen(source):
            KNOWN.append(source)
            continue
        if file["doc"] or suffix and suffix != ".zip" and suffix not in SOUND:
            OTHER.append("Google document" if file["doc"] else suffix)
            continue
        if not suffix or suffix == ".zip":  # what it is shows only when it is here
            target = library.INCOMING / file["id"]
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                print(f"downloading {f'{i} of {len(files)}: ' if folder else ''}{file['name'] or 'the file'}", flush=True)
                try:
                    name = drive.download(file["id"], target, file["key"])
                except drive.DriveError as error:
                    if not folder:
                        raise

                    def fail(_, error=error):
                        raise error

                    yield Found(file["name"], file["path"], fail, source=source)  # the other files of the folder still come in
                    continue
                target.with_suffix(".name").write_text(name or file["name"], encoding="utf-8")
            name = target.with_suffix(".name").read_text(encoding="utf-8")
            if zipfile.is_zipfile(target):
                OPENED[source] = "zip"
                yield from in_zip(target)
            elif name := recording_name(name, lambda target=target: start_of(target)):
                yield Found(name, file["path"], lambda to, target=target: shutil.copyfile(target, to), source=source)
            else:
                OPENED[source] = "other"
            continue

        def save(target, file=file, i=i):
            print(f"downloading {i} of {len(files)}: {file['name']}", flush=True)
            drive.download(file["id"], target, file["key"])

        yield Found(file["name"], file["path"], save, source=source)


def look(place, seen):
    if drive.folder_id(place) or drive.file_id(place):
        return in_drive(place, seen)
    if re.match(r"https?://", place):
        raise ValueError("this link isn't a Google Drive folder. Links to other sites don't work here: download the recordings, and import the folder")
    path = Path(place).expanduser().resolve()
    if path.is_dir():
        return in_folder(path)
    if path.is_file() and zipfile.is_zipfile(path):
        return in_zip(path)
    if path.is_file() and (name := recording_name(path.name, lambda: start_of(path))):
        return [Found(name, (), lambda target: shutil.copyfile(path, target), date.fromtimestamp(path.stat().st_mtime))]
    raise ValueError("no such folder or ZIP file" if not path.exists() else "this file is neither a ZIP nor a recording")


# ---- one recording


def probe(path):
    """How long it is, and when it was recorded if the file says so."""
    done = subprocess.run([tool("ffprobe"), "-v", "warning", "-show_entries", "format=duration:format_tags:stream=codec_type:stream_tags", "-of", "json", str(path)],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    data = json.loads(done.stdout or "{}")
    if not any(s.get("codec_type") == "audio" for s in data.get("streams", [])):
        return 0, None
    seconds = float(data.get("format", {}).get("duration") or 0)
    if not seconds or "Estimating duration" in done.stderr:  # made in a browser, or two files that were joined: only listening to the end tells how long it is
        shown = subprocess.run([tool("ffmpeg"), "-nostdin", "-i", str(path), "-vn", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
        times = re.findall(r"time=(\d+):(\d\d):(\d\d(?:\.\d+)?)", shown)
        seconds = sum(float(n) * size for n, size in zip(times[-1], (3600, 60, 1))) if times else 0
    tags = {k.lower(): v for part in [*data.get("streams", []), data.get("format", {})] for k, v in part.get("tags", {}).items()}
    for name in ("com.apple.quicktime.creationdate", "creation_time", "date"):
        if found := re.match(r"(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?", tags.get(name, "")):
            try:
                made = datetime(*(int(n) for n in found.groups(default="0")))
            except ValueError:
                continue
            if 2000 <= made.year and made <= datetime.now() + timedelta(days=1):
                return round(seconds, 1), made
    return round(seconds, 1), None


def fetch(found, n):
    """Copies one recording to this computer. What is wrong with it goes into row["skip"]."""
    target = library.INCOMING / (found.source.split(":")[-1] or f"{os.getpid()}-{n}")
    if not target.exists():
        found.save(target)
    if found.source:  # Drive says when the file was changed, and the download keeps that
        found.changed = date.fromtimestamp(target.stat().st_mtime)
    digest = hashlib.sha256()
    with open(target, "rb") as f:
        while chunk := f.read(1 << 22):
            digest.update(chunk)
    seconds, made = probe(target)
    found.row = {"key": digest.hexdigest()[:12], "seconds": seconds, "made": made, "file": target}
    return found


# ---- dates, numbers and ids


def wrong_year(days):
    """People who type a date after the year has changed often write last year's. A Hebrew year has 353 to 385 days."""
    return days > 300 and min(days % 365.25, 365.25 - days % 365.25) < 21


def dated(group):
    """The date of each recording, and how it is known. A file date counts only where the files of a folder have different ones:
    otherwise it is the day on which somebody copied them all."""
    days = Counter(f.changed for f in group if f.changed)
    spread = len(days) >= 0.8 * len(group)
    for f in group:
        named, made = dates.from_name(f.stem), f.row["made"] and f.row["made"].date()
        apart = abs((made - named).days) if made and named else 0
        f.row["other"] = made if apart > 2 and not dates.by_whatsapp(f.name) else None
        if named and not dates.by_whatsapp(f.name) and not wrong_year(apart):
            day, how = named, "name"
        elif made:
            day, how = made, "recording"
        elif f.sent:
            day, how = f.sent.date(), "chat"
        elif named:
            day, how = named, "whatsapp"
        elif spread and f.changed:
            day, how = f.changed, "file"
        else:
            day, how = None, ""
        f.row.update(day=day, how=how)


def natural(text):
    return [int(part) if part.isdecimal() else part for part in re.split(r"(\d+)", text)]


def ids(new, taken):
    """The date is the id, and a second lesson on a day gets -2. Where no date is known, a running number."""
    taken = set(taken)
    order = lambda f: (f.row["day"] or date.max, f.series, f.row["made"] or f.sent or datetime.max, dates.lesson_number(f.stem) or 0, natural(f.stem))
    running = max([int(i) for i in taken if i.isdecimal()], default=0)
    for f in sorted(new, key=order):
        if f.row["day"]:
            base, n = str(f.row["day"]), 1
            while (name := base if n == 1 else f"{base}-{n}") in taken:
                n += 1
        else:
            running += 1
            name = f"{running:03}"
        taken.add(name)
        f.row["id"] = name
        yield f


EXAMPLE = {  # what library.json says about the lessons that the library came with, and what it says when they are gone
    "title": ("ספרייה לדוגמה", "ספריית השיעורים"),
    "about": ("שלושה שיעורים קצרים על איך בונים ספרייה כזאת: להקליט, לסכם ולשמור על הפרטיות.", ""),
    "permission": ("השיעורים לדוגמה נכתבו בשביל הספרייה הזאת והוקראו בקול של מחשב.", ""),
    "repo": ("sagi770/shiur-library", ""),
}


def drop_samples(entries):
    """The first real recording replaces the lessons that the library came with. What library.json says about them goes too, and what the owner
    already wrote there stays."""
    samples = [e for e in entries if e.get("sample")]
    for e in samples:
        for path in (library.CONTENT / "transcripts" / f"{e['id']}.txt", library.CONTENT / "lessons" / f"{e['id']}.md"):
            path.unlink(missing_ok=True)
    if samples:
        settings = library.ROOT / "library.json"
        text = settings.read_text(encoding="utf-8")
        for name, (was, now) in EXAMPLE.items():
            text = text.replace(f'"{name}": {json.dumps(was, ensure_ascii=False)}', f'"{name}": {json.dumps(now, ensure_ascii=False)}')
        library.write(settings, text)
    return [e for e in entries if not e.get("sample")]


def main():
    parser = argparse.ArgumentParser(prog="npm run import --", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("places", nargs="*", metavar="PLACE")
    parser.add_argument("--min-minutes", type=float, default=5)
    parser.add_argument("--series")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    tool("ffprobe")
    for each in (OPENED, KNOWN, OTHER):
        each.clear()

    memory = library.read(library.SOURCES, {"places": [], "files": {}})
    places = [p if re.match(r"https?://", p) else str(Path(p).expanduser().resolve()) for p in args.places] or memory["places"]
    if not places:
        parser.error("say where the recordings are: a link to a Drive folder, a ZIP file or a folder")
    entries = library.catalog()
    keys = {e["key"]: e for e in entries}

    if args.dry_run and any(drive.folder_id(p) for p in places):  # how long each one is shows only after a download
        for place in filter(drive.folder_id, places):
            files = list(drive.list_folder(*drive.folder_id(place)))
            print(f"{place}: {len(files)} files\n" + "\n".join("  " + "/".join([*f["path"], f["name"]]) for f in files))
        places = [p for p in places if not drive.folder_id(p)]
    library.INCOMING.mkdir(parents=True, exist_ok=True)

    def seen(source):
        """Was this file of a Drive folder downloaded before, and is there nothing more to do with it?"""
        key, minutes = memory["files"].get(source, (None, 0))
        return key in keys or key == "other" or key == "zip" and minutes <= args.min_minutes or key is not None and minutes < args.min_minutes

    found = []
    for place in places:
        try:
            found += look(place, seen)
        except (ValueError, OSError, zipfile.BadZipFile, drive.DriveError) as error:
            sys.exit(f"{place}\n  {error}")
    for f in found:
        f.series = args.series if args.series is not None else ", ".join(f.folders)

    ready, problems = [], []
    with ThreadPoolExecutor(4) as pool:
        for f, job in [(f, pool.submit(fetch, f, n)) for n, f in enumerate(found)]:
            try:
                ready.append(job.result())
            except (OSError, zipfile.BadZipFile, drive.DriveError) as error:
                problems.append((f, str(error)))

    new, left = {}, Counter()
    for f in ready:
        key, minutes = f.row["key"], f.row["seconds"] / 60
        if key in keys:
            left["here already"] += 1
        elif key in new:
            left["the same recording under another name"] += 1
            new[key].changed = min(filter(None, (new[key].changed, f.changed)), default=None)  # the first upload is closer to the lesson
        elif not f.row["seconds"]:
            left["no sound in the file"] += 1
        elif minutes < args.min_minutes:
            left[f"shorter than {args.min_minutes:g} minutes (--min-minutes 0 brings them too)"] += 1
        else:
            new[key] = f
    groups = {}
    for f in new.values():
        groups.setdefault(f.series, []).append(f)
    for group in groups.values():
        dated(group)
    rows = list(ids(new.values(), (e["id"] for e in entries if not e.get("sample"))))

    if rows:
        total = sum(f.row["seconds"] for f in rows) / 3600
        print(f"\n{'These would come in' if args.dry_run else 'New'}: {len(rows)} recording{'' if len(rows) == 1 else 's'}, {total:.1f} hours\n\n  {'id':<13} {'min':>4}  {'date from':<10} name")
        for f in rows:
            print(f"  {f.row['id']:<13} {f.row['seconds'] / 60:>4.0f}  {f.row['how'] or 'not known':<10} {f.stem}{f'  ({f.series})' if f.series else ''}")
        for f in rows:
            if f.row["other"]:
                print(f"\n  {f.row['id']}: its name says {dates.from_name(f.stem)}, and the recording itself says {f.row['other']}")
    if OTHER:
        left[f"not a recording ({', '.join(sorted(set(OTHER)))})"] = len(OTHER)
    for reason, count in left.items():
        print(f"\nLeft out, {reason}: {count}")
    for f, error in problems:
        print(f"\nDid not work: {f.name}: {error}")

    if not args.dry_run:
        library.RECORDINGS.mkdir(parents=True, exist_ok=True)
        if rows:
            entries = drop_samples(entries)
        for f in rows:
            shutil.move(f.row["file"], library.RECORDINGS / f"{f.row['key']}{f.suffix}")
            number = dates.lesson_number(f.stem)
            entries.append({"id": f.row["id"], "date": str(f.row["day"]) if f.row["day"] else None, "key": f.row["key"], "seconds": f.row["seconds"],
                            **({"name": name} if (name := dates.given(f.stem)) else {}), **({"number": number} if number else {}), **({"series": f.series} if f.series else {})})
            if f.hint:
                library.write(library.HINTS / f"{f.row['key']}.md", f.hint)
        library.write_catalog(entries)
        memory["places"] = list(dict.fromkeys([*memory["places"], *places]))
        memory["files"].update({f.source: [f.row["key"], round(f.row["seconds"] / 60, 2)] for f in ready if f.source})
        memory["files"].update({source: [kind, args.min_minutes] for source, kind in OPENED.items() if kind == "other" or not problems})
        library.write(library.SOURCES, json.dumps(memory, ensure_ascii=False, indent=1))
    for path in library.INCOMING.glob("*"):
        if not path.name.endswith(".part") or not problems:
            path.unlink()

    if rows and not args.dry_run:
        if any(f.row["how"] == "file" for f in rows):
            print("\nA date from the file is the day on which the file was saved. Look at those before you go on.")
        print("\nIs a date or a name wrong? Correct it now in content/catalog.json, before anything is shared.\nNext: npm run transcribe")
    elif not rows and places:
        print("\nNothing new." if found or KNOWN else "\nThere is no recording there.")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
