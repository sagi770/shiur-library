import unittest

from pipeline.turns import as_text, doubts, one_teacher, smooth, tidy


def say(who, text, start, step=0.4):
    """A word every 0.4 seconds"""
    return [[start + i * step, start + i * step + 0.3, " " + w, who] for i, w in enumerate(text.split())]


class Turns(unittest.TestCase):
    def test_the_one_who_talks_most_is_the_teacher(self):
        words = say(1, "אפשר לשאול?", 0) + say(2, "בוודאי. המשנה אומרת שמי שחזר בו ידו על התחתונה, וכך פוסקים.", 2) + say(3, "למה?", 9)
        self.assertEqual(as_text(words, "הרב"), "[0:00] 2: אפשר לשאול?\n[0:02] הרב: בוודאי. המשנה אומרת שמי שחזר בו ידו על התחתונה, וכך פוסקים.\n[0:09] 3: למה?\n")

    def test_a_stray_word_joins_its_sentence_and_a_reply_stays(self):
        words = say(1, "המשנה אומרת שמי שחזר", 0) + say(2, "בו", 1.6) + say(1, "ידו על התחתונה.", 2.0) + say(2, "כן, נכון מאוד.", 4) + say(1, "ולכן הוא משלם.", 6)
        self.assertEqual([w[3] for w in smooth(words)], [1] * 8 + [2] * 3 + [1] * 3)

    def test_a_teacher_who_got_a_new_number(self):
        talk = lambda who, a, b: [[t, t + 0.9, " מילה", who] for t in range(a, b)]
        self.assertEqual({w[3] for w in one_teacher(talk(1, 0, 1800) + talk(2, 1800, 3000))}, {1})
        self.assertEqual({w[3] for w in one_teacher(talk(1, 0, 900) + talk(2, 900, 1000) + talk(1, 1000, 1800) + talk(2, 1800, 3000))}, {1, 2})

    def test_loops_and_split_numbers(self):
        self.assertEqual(tidy("שלום " + "כן כן כן כן כן כן כן כן"), "שלום כן כן כן")
        self.assertEqual(tidy("עולה 2 ,000 שקל, יום -יום, רש\"י ור ' מאיר"), "עולה 2,000 שקל, יום-יום, רש״י ור׳ מאיר")

    def test_doubts(self):
        words = say(1, "מילה " * 600, 0) + say(1, "תודה רבה " * 8, 400)
        found = doubts([w if i > 7 else [w[0], w[1], f" מילה{i}", 1] for i, w in enumerate(words)], 900)
        self.assertTrue(any("תודה רבה" in what for _, what in found))
        self.assertTrue(any("nothing until 15:00" in what for _, what in found))


if __name__ == "__main__":
    unittest.main()
