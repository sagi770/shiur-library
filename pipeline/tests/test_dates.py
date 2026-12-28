import unittest
from datetime import date

from pipeline.dates import by_whatsapp, from_hebrew, from_name, given, lesson_number


class Names(unittest.TestCase):
    def test_dates_that_people_and_programs_write(self):
        for name, want in {
            "2025-03-18 שיעור": date(2025, 3, 18),
            "20250318_shiur": date(2025, 3, 18),
            "PTT-20260102-WA0003": date(2026, 1, 2),
            "00000012-AUDIO-2026-01-02-20-11-33": date(2026, 1, 2),
            "WhatsApp Audio 2025-03-18 at 22.15.33": date(2025, 3, 18),
            "שיעור 18.3.25": date(2025, 3, 18),
            "שיעור מס 7 - 5-4-2025": date(2025, 4, 5),
            "הלכות שבת 1_2_25": date(2025, 2, 1),
            "ה׳ טבת תשפ״ז": date(2026, 12, 15),
            'שיעור י"ט כסלו תשפ"ה': date(2024, 12, 20),
            "ט״ו בשבט תשפ״ו": date(2026, 2, 2),
            "יד אדר תשפד": date(2024, 3, 24),
            "ז אדר א תשפד": date(2024, 2, 16),
            "כח מנחם אב תשפה": date(2025, 8, 22),
        }.items():
            self.assertEqual(from_name(name), want, name)

    def test_what_is_not_a_date(self):
        for name in ("שיעור מס 7", "מסכת ברכות- שיעור מס' 7", "דף יב ע״א", "35.13.24", "2024-13-40", "קובץ 0123456789", "גרסה 1.2.3.4", "רב פפא אמר"):
            self.assertIsNone(from_name(name), name)

    def test_a_day_that_the_month_does_not_have(self):
        self.assertIsNone(from_hebrew(5786, 10, 30))  # Tevet has 29 days
        self.assertIsNone(from_name("ל טבת תשפו"))

    def test_the_names_that_whatsapp_gives(self):
        self.assertTrue(by_whatsapp("PTT-20260102-WA0003.opus"))
        self.assertTrue(by_whatsapp("00000012-AUDIO-2026-01-02-20-11-33.opus"))
        self.assertFalse(by_whatsapp("שיעור 18.3.25.m4a"))

    def test_the_name_that_a_person_gave(self):
        for name in ("PTT-20261103-WA0001", "00000012-AUDIO-2026-01-02-20-11-33", "WhatsApp Audio 2025-03-18 at 22.41.30", "WhatsApp Ptt 2025-03-18 at 10.41.30 PM (1)", "Recording 12",
                     "New Recording 5", "הקלטה חדשה 3", "הקלטה", "AUD-20240101-WA0002", "Voice 003", "20261103_194512"):
            self.assertEqual(given(name), "", name)
        for name, want in {"שיעור מס_ 86": "שיעור מס 86", "00000004-שיעור שני": "שיעור שני", "הקלטה מהשיעור": "הקלטה מהשיעור", "Recording of the lesson": "Recording of the lesson",
                           "18.3.25 פתיחה": "18.3.25 פתיחה", "Voice of Torah 3": "Voice of Torah 3"}.items():
            self.assertEqual(given(name), want, name)

    def test_lesson_numbers(self):
        for name, want in {"שיעור מס_ 86": 86, "מסכת ברכות- שיעור מס' 7": 7, "שיעור מספר 23": 23, "שיעור 31": 31, "03 הלכות ברכות": 3, "Lesson 9 - Tanya": 9,
                           "18.3.25": None, "דף יב": None, "2025-03-18": None}.items():
            self.assertEqual(lesson_number(name), want, name)


if __name__ == "__main__":
    unittest.main()
