"""The import from end to end, on sounds that are made here, with a server that answers like Google Drive."""
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import zipfile
from contextlib import redirect_stderr, redirect_stdout
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock
from urllib.parse import parse_qs, quote, urlparse

from pipeline import bring, drive, library

FOLDER, INNER = "folderAAAAAAAAAA", "folderBBBBBBBBBB"


def sound(path, tone, seconds=2, made=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency={tone}:duration={seconds}", "-ac", "1", "-ar", "16000",
                    *(["-metadata", f"creation_time={made}"] if made else []), str(path)], check=True)
    return path


class FakeDrive(BaseHTTPRequestHandler):
    lists, files, cut, asked = {}, {}, set(), []

    def do_GET(self):
        url = urlparse(self.path)
        id = parse_qs(url.query)["id"][0]
        self.asked.append((url.path, id, self.headers.get("Range")))
        if url.path == "/list":
            if id not in self.lists:
                return self.send_error(401)
            links = {True: "drive.google.com/drive/folders/{}", False: "drive.google.com/file/d/{}/view", "doc": "docs.google.com/document/d/{}/edit"}
            rows = "".join(f'<div class="flip-entry" id="entry-{i}" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://{links[folder].format(i)}" '
                           f'target="_blank"><div class="flip-entry-title">{name}</div></a></div></div>' for i, name, folder in self.lists[id])
            return self.answer(f'<html><div class="flip-entries">{rows}</div></html>'.encode(), "text/html")
        if id not in self.files:
            return self.answer(b"<html>You need access</html>", "text/html")
        name, data = self.files[id]
        start = int(re.match(r"bytes=(\d+)-", self.headers.get("Range") or "bytes=0-")[1])
        self.send_response(206 if start else 200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", f"attachment; filename=\"x\"; filename*=UTF-8''{quote(name)}")
        self.send_header("Last-Modified", "Sun, 04 Jan 2026 19:32:40 GMT")
        self.send_header("Content-Length", str(len(data) - start))
        self.end_headers()
        if id in self.cut:  # the connection breaks in the middle, once
            self.cut.discard(id)
            self.wfile.write(data[start:start + len(data) // 2])
            self.close_connection = True
            return
        self.wfile.write(data[start:])

    def answer(self, data, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
class Import(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        root = self.dir / "library"
        paths = {"ROOT": root, "CONTENT": root / "content", "WORK": root / "work", "CATALOG": root / "content" / "catalog.json", "SOURCES": root / "work" / "sources.json",
                 **{name: root / "work" / name.lower() for name in ("RECORDINGS", "TEXTS", "HINTS", "INCOMING")}}
        patch = mock.patch.multiple(library, **paths)
        patch.start()
        self.addCleanup(patch.stop)

    def run_import(self, *args):
        """(exit code, what was printed)"""
        out = io.StringIO()
        with mock.patch.object(sys, "argv", ["import", *map(str, args)]), redirect_stdout(out), redirect_stderr(out):
            try:
                bring.main()
                code = 0
            except SystemExit as end:
                code = end.code if isinstance(end.code, int) else print(end.code, file=out) or 1
        return code, out.getvalue()

    def test_a_folder(self):
        place = self.dir / "in"
        first = sound(place / "הלכות שבת" / "שיעור 1 18.3.25.mp3", 300)
        shutil.copy(first, place / "עותק של שיעור 1.mp3")
        sound(place / "הלכות שבת" / "שיעור 2.m4a", 400, made="2025-04-05T19:00:00Z")
        sound(place / "הלכות שבת" / "שיעור 2 חלק ב.m4a", 450, made="2025-04-05T20:30:00Z")
        sound(place / "קצר.mp3", 500, seconds=1)
        (place / "not a sound.mp3").write_text("hello")
        code, text = self.run_import(place, "--min-minutes", 0.02)
        self.assertEqual(code, 0, text)
        entries = library.catalog()
        self.assertEqual([e["id"] for e in entries], ["2025-03-18", "2025-04-05", "2025-04-05-2"])
        self.assertIn("the same recording under another name: 1", text)
        self.assertEqual(entries[1]["series"], "הלכות שבת")
        self.assertEqual(entries[1]["number"], 2)
        self.assertTrue(all(library.recording(e["key"]).exists() for e in entries))
        self.assertTrue(first.exists())
        self.assertIn("shorter than 0.02 minutes (--min-minutes 0 brings them too): 1", text)
        self.assertIn("no sound in the file: 1", text)
        self.assertEqual(list(library.INCOMING.glob("*")), [])
        code, text = self.run_import("--min-minutes", 0.02)  # the same places again
        self.assertIn("Nothing new", text)
        self.assertEqual(library.catalog(), entries)

    def test_files_that_were_all_copied_on_one_day_have_no_date(self):
        place = self.dir / "in"
        for n in (10, 2, 1):
            sound(place / f"שיעור {n}.mp3", 300 + n * 50)
        code, text = self.run_import(place, "--min-minutes", 0)
        self.assertEqual(code, 0, text)
        self.assertEqual([(e["id"], e["date"], e["name"]) for e in library.catalog()], [("001", None, "שיעור 1"), ("002", None, "שיעור 2"), ("003", None, "שיעור 10")])

    def test_file_dates_count_when_each_file_has_its_own(self):
        place = self.dir / "in"
        for n in (1, 2, 3):
            path = sound(place / f"שיעור {n}.mp3", 300 + n * 50)
            when = 1767800000 + n * 7 * 86400
            os.utime(path, (when, when))
        _, text = self.run_import(place, "--min-minutes", 0)
        self.assertEqual([e["id"] for e in library.catalog()], ["2026-01-14", "2026-01-21", "2026-01-28"])
        self.assertIn("A date from the file", text)

    def test_a_recording_that_was_uploaded_twice_has_the_first_date(self):
        place = self.dir / "in"
        for n, (name, day) in enumerate({"דף יב": 12, "דף יא עד יב": 18, "דף יג": 25}.items()):
            path = sound(place / f"{name}.mp3", 300 + max(n, 1) * 50)
            os.utime(path, (1754900000 + day * 86400,) * 2)
        code, text = self.run_import(place, "--min-minutes", 0)
        self.assertEqual(code, 0, text)
        self.assertEqual([(e["id"], e["name"]) for e in library.catalog()], [("2025-08-23", "דף יא עד יב"), ("2025-09-05", "דף יג")])
        self.assertIn("the same recording under another name: 1", text)

    def test_a_name_with_last_years_date(self):
        place = self.dir / "in"
        sound(place / "שיעור ה שבט תשפה.mp3", 300, made="2026-01-23T19:00:00Z")  # it was 5786
        sound(place / "שיעור 1.3.2026.mp3", 350, made="2026-04-20T09:00:00Z")  # cut and saved again seven weeks later
        _, text = self.run_import(place, "--min-minutes", 0)
        self.assertEqual([e["id"] for e in library.catalog()], ["2026-01-23", "2026-03-01"])
        self.assertIn("its name says 2025-02-03", text)
        self.assertIn("the recording itself says 2026-04-20", text)

    def test_recordings_that_were_saved_without_an_extension(self):
        place = self.dir / "in"
        place.mkdir()
        for n, (kind, name) in enumerate({"opus": "תענית - יט עמ' ב", "m4a": "תענית דף ב", "mp3": "שיעור 12.5", "wav": "שיעור 3", "aac": "שיעור 4", "flac": "שיעור ב.א"}.items()):
            shutil.move(sound(self.dir / f"{n}.{kind}", 300 + n * 50), place / name)
        (place / "רשימה").write_text("hello")
        (place / "מקורות.pdf").write_text("hello")
        with zipfile.ZipFile(self.dir / "drive.zip", "w") as z:
            for path in place.iterdir():
                z.write(path, f"תענית/{path.name}")
        for source in (place, self.dir / "drive.zip"):
            with self.subTest(source.name):
                library.write_catalog([])
                code, text = self.run_import(source, "--min-minutes", 0)
                self.assertEqual(code, 0, text)
                self.assertEqual(sorted(e["name"] for e in library.catalog()), sorted(["תענית - יט עמ' ב", "תענית דף ב", "שיעור 12.5", "שיעור 3", "שיעור 4", "שיעור ב.א"]))
                self.assertEqual({library.recording(e["key"]).suffix for e in library.catalog()}, {".ogg", ".m4a", ".mp3", ".wav", ".aac", ".flac"})
                self.assertIn("Left out, not a recording (.pdf, no extension): 2", text)

    def test_a_place_without_recordings(self):
        (self.dir / "in").mkdir()
        (self.dir / "in" / "מקורות.pdf").write_text("hello")
        code, text = self.run_import(self.dir / "in")
        self.assertEqual(code, 0, text)
        self.assertIn("Left out, not a recording (.pdf): 1", text)
        self.assertIn("There is no recording there.", text)
        self.assertNotIn("Nothing new", text)

    def test_a_length_that_the_file_only_lets_guess_is_measured(self):
        place = self.dir / "in"
        place.mkdir()
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=5:r=44100", "-f", "lavfi", "-i", "sine=frequency=300:duration=25",
                        "-filter_complex", "[0][1]concat=n=2:v=0:a=1", "-q:a", "4", "-write_xing", "0", str(place / "שיעור 5².mp3")], check=True)
        code, text = self.run_import(place, "--min-minutes", 0)
        self.assertEqual(code, 0, text)
        self.assertAlmostEqual(library.catalog()[0]["seconds"], 30, delta=0.5)  # by its first part it would be 15

    def test_a_zip_that_would_fill_the_computer(self):
        zeros = bytes(3 << 20)
        with zipfile.ZipFile(self.dir / "sound.zip", "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("שיעור 1.mp3", zeros)
            z.writestr("שיעור 2.mp3", sound(self.dir / "2.mp3", 300).read_bytes())
        code, text = self.run_import(self.dir / "sound.zip", "--min-minutes", 0)
        self.assertEqual(code, 1)
        self.assertIn("שיעור 1.mp3: it opens to 3 MB from 2 KB", text)
        self.assertEqual([e["name"] for e in library.catalog()], ["שיעור 2"])
        with zipfile.ZipFile(self.dir / "chat.zip", "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("_chat.txt", zeros)
        code, text = self.run_import(self.dir / "chat.zip")
        self.assertEqual(code, 1)
        self.assertIn("it opens to 3 MB from 2 KB", text)

    def test_a_whatsapp_export(self):
        sound(self.dir / "a.opus", 300), sound(self.dir / "b.opus", 400), sound(self.dir / "c.opus", 500, seconds=1)
        with zipfile.ZipFile(self.dir / "chat.zip", "w") as z:
            z.write(self.dir / "a.opus", "00000002-AUDIO-2026-01-05-22-41-30.opus")
            z.write(self.dir / "b.opus", "00000004-שיעור שני.opus")
            z.write(self.dir / "c.opus", "00000005-AUDIO-2026-01-12-22-50-00.opus")
            z.writestr("_chat.txt", "[5.1.2026, 22:41:30] ראובן: \u200e<מצורף: 00000002-AUDIO-2026-01-05-22-41-30.opus>\n[5.1.2026, 22:43:00] ראובן: שיעור ראשון על מידת ההודיה\n"
                       "[13.1.2026, 0:12:00] ראובן: \u200e<מצורף: 00000004-שיעור שני.opus>\n[13.1.2026, 0:15:00] שמעון: \u200e<מצורף: 00000005-AUDIO-2026-01-12-22-50-00.opus>\n")
        code, text = self.run_import(self.dir / "chat.zip", "--min-minutes", 0.02)
        self.assertEqual(code, 0, text)
        entries = library.catalog()
        self.assertEqual([e["id"] for e in entries], ["2026-01-05", "2026-01-13"])
        self.assertIn("מידת ההודיה", (library.HINTS / f"{entries[0]['key']}.md").read_text(encoding="utf-8"))
        self.assertNotIn("ראובן", library.CATALOG.read_text(encoding="utf-8"))
        self.assertNotIn("series", entries[0])
        self.assertEqual([e.get("name") for e in entries], [None, "שיעור שני"])

    def test_hebrew_names_in_an_old_zip(self):
        info = zipfile.ZipInfo("שיעור 1.mp3")
        self.assertTrue(info.filename)
        for code in ("utf-8", "cp862"):
            old = zipfile.ZipInfo("x")
            old.filename, old.flag_bits = "שיעור 1.mp3".encode(code).decode("cp437"), 0
            self.assertEqual(bring.real_name(old), "שיעור 1.mp3")

    def test_the_samples_go_when_the_first_recording_comes(self):
        library.write_catalog([{"id": "001", "date": None, "key": "x", "seconds": 60, "name": "דוגמה", "sample": True}])
        library.write(library.CONTENT / "lessons" / "001.md", "x")
        example = {name: was for name, (was, _) in bring.EXAMPLE.items()}
        library.write(library.ROOT / "library.json", json.dumps({**example, "speaker": "המרצה"}, ensure_ascii=False, indent=2))
        sound(self.dir / "in" / "שיעור 1.mp3", 300, made="2025-01-01T10:00:00Z")
        self.run_import(self.dir / "in", "--min-minutes", 0, "--dry-run")
        self.assertEqual(library.catalog()[0]["id"], "001")
        self.run_import(self.dir / "in", "--min-minutes", 0)
        self.assertEqual([e["id"] for e in library.catalog()], ["2025-01-01"])
        self.assertFalse((library.CONTENT / "lessons" / "001.md").exists())
        self.assertEqual(library.config(), {"title": "ספריית השיעורים", "about": "", "permission": "", "repo": "", "speaker": "המרצה"})

    def test_what_the_owner_wrote_before_the_first_recording_stays(self):
        library.write_catalog([{"id": "001", "date": None, "key": "x", "seconds": 60, "name": "דוגמה", "sample": True}])
        mine = {"title": "שיעורי \"הבוקר\"", "about": "שיעור יומי.", "permission": "הרב הסכים בכתב, 1.1.2025", "repo": "someone/lessons"}
        library.write(library.ROOT / "library.json", json.dumps(mine, ensure_ascii=False, indent=2))
        sound(self.dir / "in" / "שיעור 1.mp3", 300, made="2025-01-01T10:00:00Z")
        self.run_import(self.dir / "in", "--min-minutes", 0)
        self.assertEqual([e["id"] for e in library.catalog()], ["2025-01-01"])
        self.assertEqual(library.config(), mine)

    def test_the_example_library_is_known_by_its_own_words(self):
        root = Path(bring.__file__).resolve().parent.parent
        if not any(e.get("sample") for e in json.loads((root / "content" / "catalog.json").read_text(encoding="utf-8"))):
            self.skipTest("the example lessons are gone")
        settings = json.loads((root / "library.json").read_text(encoding="utf-8"))
        self.assertEqual({name: settings[name] for name in bring.EXAMPLE}, {name: was for name, (was, _) in bring.EXAMPLE.items()})

    def test_a_place_that_is_no_good(self):
        for place, why in {"https://example.com/lessons": "isn't a Google Drive folder", self.dir / "nothing": "no such folder"}.items():
            code, text = self.run_import(place)
            self.assertEqual(code, 1)
            self.assertIn(why, text)

    def test_a_drive_folder(self):
        one, two, three = (sound(self.dir / f"{n}.mp3", 300 + n * 100).read_bytes() for n in (1, 2, 3))
        FakeDrive.lists = {FOLDER: [("fileONE1111111", "שיעור 1 &amp; פתיחה.mp3", False), (INNER, "הלכות", True), ("fileDOC1111111", "מקורות.pdf", False), (FOLDER, "קיצור לאותה תיקייה", True),
                                    ("fileTXT1111111", "רשימה", False), ("fileGDOC111111", "רשימת השיעורים", "doc")],
                           INNER: [("fileTWO1111111", "שיעור 5.1.2026", False)]}
        FakeDrive.files = {"fileONE1111111": ("1.mp3", one), "fileTWO1111111": ("שיעור 5.1.2026", two), "fileTXT1111111": ("רשימה", b"hello")}
        FakeDrive.cut, FakeDrive.asked = {"fileTWO1111111"}, []
        server = ThreadingHTTPServer(("127.0.0.1", 0), FakeDrive)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}"
        with mock.patch.multiple(drive, LIST=f"{base}/list", FILE=f"{base}/file"), mock.patch("time.sleep"):
            link = f"https://drive.google.com/drive/folders/{FOLDER}?usp=sharing"
            code, text = self.run_import(link, "--dry-run")
            self.assertIn("הלכות/שיעור 5.1.2026", text)
            self.assertFalse([a for a in FakeDrive.asked if a[0] == "/file"])
            code, text = self.run_import(link, "--min-minutes", 0)
            self.assertEqual(code, 0, text)
            entries = library.catalog()
            self.assertEqual([(e["id"], e["name"], e.get("series")) for e in entries], [("2026-01-04", "שיעור 1 & פתיחה", None), ("2026-01-05", "שיעור 5.1.2026", "הלכות")])
            self.assertEqual(library.recording(entries[1]["key"]).read_bytes(), two)  # whole, although the connection broke
            self.assertEqual(library.recording(entries[1]["key"]).suffix, ".mp3")  # its name in Drive has no extension
            self.assertIn("Left out, not a recording (.pdf, Google document, no extension): 3", text)
            self.assertTrue(any(a[2] for a in FakeDrive.asked))
            self.assertNotIn("fileONE", library.CATALOG.read_text(encoding="utf-8"))  # the address of a recording isn't made public

            FakeDrive.lists[FOLDER].append(("fileNEW1111111", "שיעור 12.1.2026.mp3", False))
            FakeDrive.files["fileNEW1111111"] = ("3.mp3", three)
            FakeDrive.asked = []
            code, text = self.run_import("--min-minutes", 0)  # only the new one is downloaded
            self.assertEqual([a[1] for a in FakeDrive.asked if a[0] == "/file"], ["fileNEW1111111"])
            self.assertEqual(len(library.catalog()), 3)

            FakeDrive.lists[FOLDER].append(("fileCLOSED1111", "שיעור סגור", False))
            code, text = self.run_import("--min-minutes", 0)  # one file that can't be downloaded doesn't stop the others
            self.assertEqual(code, 1)
            self.assertIn("Did not work: שיעור סגור: Google sent a page instead of the file", text)
            self.assertNotIn("There is no recording there", text)

            code, text = self.run_import("https://drive.google.com/drive/folders/folderCLOSED111")
            self.assertEqual(code, 1)
            self.assertIn("Anyone with the link", text)
            self.assertIn("import the ZIP files", text)  # whoever isn't the owner can't open it to everyone

    def test_a_zip_on_drive(self):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as z:
            z.writestr("שיעורים/שיעור 8.1.2026.mp3", sound(self.dir / "1.mp3", 300).read_bytes())
        FakeDrive.files, FakeDrive.cut = {"fileZIP1111111": ("שיעורים.zip", data.getvalue())}, set()
        server = ThreadingHTTPServer(("127.0.0.1", 0), FakeDrive)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with mock.patch.object(drive, "FILE", f"http://127.0.0.1:{server.server_port}/file"):
            code, text = self.run_import("https://drive.google.com/file/d/fileZIP1111111/view?usp=sharing", "--min-minutes", 0)
        self.assertEqual(code, 0, text)
        self.assertEqual([e["id"] for e in library.catalog()], ["2026-01-08"])
        self.assertEqual(json.loads(library.SOURCES.read_text())["files"], {"drive:fileZIP1111111": ["zip", 0]})


if __name__ == "__main__":
    unittest.main()
