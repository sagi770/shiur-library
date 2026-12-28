import unittest
from datetime import datetime

from pipeline.whatsapp import find_recordings, hint, is_chat, read_chat

IPHONE = """[18.3.2025, 21:02:11] Group: \u200eMessages and calls are end-to-end encrypted.
[18.3.2025, 22:40:05] ראובן: מישהו הקליט?
\u200f[18.3.2025, 22:41:30] שמעון: \u200e<מצורף: 00000003-AUDIO-2025-03-18-22-41-30.opus>
[18.3.2025, 22:42:00] שמעון: שיעור ראשון, מאימתי קורין
שורה שנייה של אותה הודעה
[5.4.2025, 22:50:00] שמעון: \u200e<מצורף: 00000005-שיעור מס' 2.m4a>
[5.4.2025, 22:51:00] לוי: תודה
"""
ANDROID = """3/18/25, 9:02 PM - Messages and calls are end-to-end encrypted.
3/18/25, 9:41\u202fPM - Shimon: \u200ePTT-20250318-WA0003.opus (file attached)
4/5/25, 12:05 AM - Shimon: PTT-20250405-WA0001.opus (file attached)
second lesson: page 2
"""
SMALL_NUMBERS = """1/2/25, 20:00 - A: one
2/2/25, 20:00 - A: two
1/3/25, 20:00 - A: three
"""


class Chats(unittest.TestCase):
    def test_an_iphone_export(self):
        messages = read_chat(IPHONE)
        self.assertEqual(len(messages), 6)
        self.assertEqual(messages[2]["time"], datetime(2025, 3, 18, 22, 41, 30))
        self.assertEqual(messages[3]["text"], "שיעור ראשון, מאימתי קורין\nשורה שנייה של אותה הודעה")
        self.assertEqual(messages[0]["who"], "Group")

    def test_an_android_export_with_the_month_first(self):
        messages = read_chat(ANDROID)
        self.assertEqual([m["time"] for m in messages], [datetime(2025, 3, 18, 21, 2), datetime(2025, 3, 18, 21, 41), datetime(2025, 4, 5, 0, 5)])
        self.assertEqual(messages[0]["who"], "")

    def test_the_order_of_the_dates_tells_day_from_month(self):
        self.assertEqual([m["time"].month for m in read_chat(SMALL_NUMBERS)], [2, 2, 3])

    def test_the_message_that_brought_a_file(self):
        messages = read_chat(IPHONE)
        names = ["chat/00000003-AUDIO-2025-03-18-22-41-30.opus", "chat/00000005-שיעור מס' 2.m4a", "chat/not-in-the-text.opus"]
        self.assertEqual(find_recordings(messages, names), {names[0]: 2, names[1]: 5 - 1})

    def test_the_hint_stops_at_the_next_recording(self):
        messages = read_chat(IPHONE)
        text = hint(messages, 2, {2, 4})
        self.assertIn("מישהו הקליט?", text)
        self.assertIn("שורה שנייה", text)
        self.assertNotIn("תודה", text)

    def test_which_file_is_the_chat(self):
        self.assertEqual(is_chat(["a/_chat.txt", "a/x.opus"]), "a/_chat.txt")
        self.assertEqual(is_chat(["WhatsApp Chat with שיעור.txt", "x.opus"]), "WhatsApp Chat with שיעור.txt")
        self.assertIsNone(is_chat(["notes.txt", "x.opus"]))


if __name__ == "__main__":
    unittest.main()
