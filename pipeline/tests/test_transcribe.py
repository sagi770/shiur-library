"""What the transcription says and leaves out. Nothing is listened to here."""
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from pipeline import library, transcribe

LESSONS = [{"id": f"2026-01-0{n}", "date": f"2026-01-0{n}", "key": str(n) * 12, "seconds": 600} for n in (1, 2, 3)]


class Jobs(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        for name in ("CATALOG", "TEXTS", "RECORDINGS"):
            patch = mock.patch.object(library, name, self.root / getattr(library, name).name)
            patch.start()
            self.addCleanup(patch.stop)
        library.RECORDINGS.mkdir()
        library.write_catalog(LESSONS)
        for lesson in LESSONS[:2]:  # the recording of the third one isn't here
            (library.RECORDINGS / f"{lesson['key']}.m4a").write_bytes(b"sound")

    def run_main(self, *words, codes=(0, 0)):
        """Runs the command. Each worker "writes" one transcript, and ends when somebody waits for it."""
        started = []

        class Worker:
            def __init__(self, command):
                self.number = len(started)
                started.append(command)

            def wait(self):
                if codes[self.number] == 0:
                    library.write(library.TEXTS / f"{LESSONS[self.number]['key']}.txt", "[0:00] a: b")
                return codes[self.number]

        out = io.StringIO()
        with mock.patch.object(transcribe.subprocess, "Popen", Worker), mock.patch.object(sys, "argv", ["transcribe", *words]), redirect_stdout(out):
            with self.assertRaises(SystemExit) as end:
                transcribe.main()
        return started, out.getvalue(), end.exception.code

    def test_the_closing_lines_come_once_and_after_all_workers(self):
        started, said, code = self.run_main("--jobs", "2")
        self.assertEqual(len(started), 2)
        self.assertTrue(all("--worker" in command for command in started))
        self.assertEqual(said.count("isn't on this computer"), 1)
        self.assertEqual(said.count("Transcripts in"), 1)
        self.assertIn("2 of 3", said)
        self.assertEqual(code, 0)

    def test_a_worker_leaves_the_closing_lines_to_the_one_that_started_it(self):
        for lesson in LESSONS[:2]:
            library.write(library.TEXTS / f"{lesson['key']}.txt", "[0:00] a: b")
        _, said, code = self.run_main("--worker")
        self.assertEqual((said, code), ("", 0))

    def test_one_that_failed_is_not_hidden_by_the_others(self):
        for wrong in (1, -9):  # it said so, or the computer stopped it
            with self.subTest(wrong):
                _, said, code = self.run_main("--jobs", "2", codes=(wrong, 0))
                self.assertEqual(code, 1)
                self.assertIn("1 of 3", said)
                (library.TEXTS / f"{LESSONS[1]['key']}.txt").unlink()


if __name__ == "__main__":
    unittest.main()
