# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#   "mlx-whisper==0.4.3; sys_platform == 'darwin' and platform_machine == 'arm64'",
#   "mlx-audio==0.6.12; sys_platform == 'darwin' and platform_machine == 'arm64'",
#   "faster-whisper==1.2.1; sys_platform != 'darwin' or platform_machine != 'arm64'",
# ]
# ///
"""Turns the recordings into text, on this computer. What is ready is skipped, so it can be stopped and started again.

  npm run transcribe                 every recording that has no transcript yet
  npm run transcribe -- <id> ...     only these
    --jobs 2                         two at a time, for a Mac with 32 GB of memory or more
    --again                          also those that have a transcript
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from pipeline import library, turns
from pipeline.library import clock


def take(lock):
    """Takes a recording for this process. A lock whose process is gone is free."""
    try:
        with open(lock, "x") as f:
            f.write(str(os.getpid()))
        return True
    except FileExistsError:
        try:
            os.kill(int(lock.read_text() or 0), 0)
            return False
        except (OSError, ValueError):
            lock.write_text(str(os.getpid()))
            return True


def written(words):
    """The text. Where nobody could tell the speakers apart, all of them are "?"."""
    return turns.as_text(words, library.config()["speaker"] if words[0][3] else "?")


def main():
    parser = argparse.ArgumentParser(prog="npm run transcribe --", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("ids", nargs="*", metavar="ID")
    parser.add_argument("--jobs", type=int, default=1)
    parser.add_argument("--again", action="store_true")
    parser.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)  # one of the jobs. Whoever started it says how it ended
    args = parser.parse_args()
    entries = [e for e in library.catalog() if not args.ids or e["id"] in args.ids]
    if unknown := set(args.ids) - {e["id"] for e in entries}:
        sys.exit(f"not in content/catalog.json: {', '.join(sorted(unknown))}")
    library.TEXTS.mkdir(parents=True, exist_ok=True)
    text = lambda e: library.TEXTS / f"{e['key']}.txt"
    heard = lambda e: library.TEXTS / f"{e['key']}.json"
    for e in entries:  # the words are here and the text isn't: no need to listen again
        if heard(e).exists() and not text(e).exists() and not args.again:
            library.write(text(e), written(json.loads(heard(e).read_text(encoding="utf-8"))["words"]))
    todo = [e for e in entries if args.again or not text(e).exists()]
    here = [e for e in todo if library.recording(e["key"])]
    if args.jobs > 1 and len(here) > 1:
        rest = [*args.ids, "--worker", *(["--again"] if args.again else [])]
        bad = any([p.wait() for p in [subprocess.Popen([sys.executable, __file__, *rest]) for _ in range(args.jobs)]])  # a list, so that it waits for all
    else:
        bad = work(here, text, heard, args.again)
    if args.worker:
        sys.exit(1 if bad else 0)
    for e in todo:
        if e not in here:
            print(f"{e['id']}: the recording isn't on this computer")
    ready = sum(text(e).exists() for e in entries)
    print(f"Transcripts in work/transcripts/: {ready} of {len(entries)}." + (" Next: npm run studio, or npm run review" if ready else ""))
    sys.exit(1 if bad else 0)


def work(entries, text, heard, again):
    """Listens to the recordings that no other process has taken, and returns how many didn't work."""
    if not entries:
        return 0
    from pipeline.listen import listen

    started, bad = time.time(), 0
    for e in entries:
        lock = library.TEXTS / f"{e['key']}.lock"
        if text(e).exists() and (not again or text(e).stat().st_mtime > started) or not take(lock):
            continue
        print(f"{e['id']}: {e['seconds'] / 60:.0f} minutes, listening", flush=True)
        at = time.time()
        try:
            seconds, words = listen(library.recording(e["key"]))
            if not words:
                raise ValueError("no speech was heard")
            library.write(heard(e), json.dumps({"seconds": seconds, "words": words}, ensure_ascii=False))
            library.write(text(e), written(words))
            people = f", {len({w[3] for w in words})} people" if words[0][3] else ""
            print(f"{e['id']}: done in {clock(time.time() - at)}, {len(words):,} words{people}", flush=True)
            for when, what in turns.doubts(words, seconds):
                print(f"    look at {clock(when)}: {what}", flush=True)
        except ValueError as error:
            bad += 1
            print(f"{e['id']}: did not work: {error}", flush=True)
        finally:
            lock.unlink(missing_ok=True)
    return bad


if __name__ == "__main__":
    main()
