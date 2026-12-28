"""Finds the date of a lesson in the name of its file: 18.3.25, 2025-03-18, PTT-20250318-WA0003, or ה׳ טבת תשפ״ז."""
import re
from datetime import date

ISO = re.compile(r"(?<!\d)(20\d\d)([-._ ]?)(\d\d)\2(\d\d)(?!\d)")
DAY_FIRST = re.compile(r"(?<![\d.])(\d{1,2})([-./_ ])(\d{1,2})\2(20\d\d|\d\d)(?![\d])")
WHATSAPP = re.compile(r"(?:PTT|AUD|VID)-\d{8}-WA\d+|-?(?:AUDIO|PTT|VIDEO)-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d|WhatsApp (?:Audio|Ptt|Video) ", re.I)
MACHINE = re.compile(r"(?:\d+-)?(?:PTT|AUD|AUDIO|VID|VIDEO|REC|(?:New )?Recording|WhatsApp (?:Audio|Ptt|Video)|Voice|הקלטה(?: חדשה)?)(?:[\s\d.:(),-]|WA|at|AM|PM)*|[\s\d.:(),-]*", re.I)

LETTERS = {**{c: i + 1 for i, c in enumerate("אבגדהוזחט")}, **{c: (i + 1) * 10 for i, c in enumerate("יכלמנסעפצ")},
           **{c: (i + 1) * 100 for i, c in enumerate("קרשת")}, "ך": 20, "ם": 40, "ן": 50, "ף": 80, "ץ": 90}
# In the order of the year that starts in Tishrei. Plain Adar is the second one in a leap year: that is where Purim is.
MONTHS = {"תשרי": 7, "חשוון": 8, "חשון": 8, "מרחשוון": 8, "מרחשון": 8, "כסלו": 9, "כסליו": 9, "טבת": 10, "שבט": 11,
          "אדר א": 12, "אדר ראשון": 12, "אדר ב": 13, "אדר שני": 13, "אדר": 13, "ניסן": 1, "אייר": 2, "סיוון": 3, "סיון": 3, "תמוז": 4,
          "מנחם אב": 5, "אב": 5, "אלול": 6}
HEBREW = re.compile(r"(?<![א-ת])([א-ל][א-ט]?)\s+ב?(" + "|".join(sorted(MONTHS, key=len, reverse=True)) + r")\s+ה?(תש[א-צ]{1,2})(?![א-ת])")


def number(letters):
    return sum(LETTERS[c] for c in letters)


def leap(year):
    return (7 * year + 1) % 19 < 7


def new_year(year):
    """The number of days from a fixed point to 1 Tishrei of this Hebrew year."""
    months = (235 * year - 234) // 19
    parts = 12084 + 13753 * months
    day = months * 29 + parts // 25920
    if 3 * (day + 1) % 7 < 3:
        day += 1
    return day


def delays(year):
    before, this, after = new_year(year - 1), new_year(year), new_year(year + 1)
    return this + (2 if after - this == 356 else 1 if this - before == 382 else 0)


def month_length(year, month):
    if month in (2, 4, 6, 10, 13) or month == 12 and not leap(year):
        return 29
    days = delays(year + 1) - delays(year)
    if month == 8 and days % 10 != 5 or month == 9 and days % 10 == 3:
        return 29
    return 30


def from_hebrew(year, month, day):
    """A Hebrew date, with the months counted from Nisan as 1, as a civil date."""
    if month == 13 and not leap(year):
        month = 12
    order = [*range(7, 14 if leap(year) else 13), *range(1, 7)]
    if day > month_length(year, month):
        return None
    days = delays(year) + sum(month_length(year, m) for m in order[:order.index(month)]) + day
    return date.fromordinal(days - 1373428)


def valid(year, month, day):
    try:
        return date(year, month, day)
    except ValueError:
        return None


def from_name(name):
    """The date that a person or a program wrote in a file name, or None."""
    text = re.sub(r"[\u200e\u200f\u202a-\u202e]", "", name)
    for year, _, month, day in ISO.findall(text):
        if found := valid(int(year), int(month), int(day)):
            return found
    for day, _, month, year in DAY_FIRST.findall(text):
        if found := valid(int(year) + (2000 if len(year) == 2 else 0), int(month), int(day)):
            return found
    plain = re.sub(r"[\"'׳״`]", "", re.sub(r"[-_.,]", " ", text))
    for day, month, year in HEBREW.findall(plain):
        if found := from_hebrew(5000 + number(year), MONTHS[month], number(day)):
            return found
    return None


def by_whatsapp(name):
    """WhatsApp gives a file the date on which it was sent. That is less than the date a person wrote."""
    return bool(WHATSAPP.search(name))


def given(name):
    """The name that a person gave to a file, or nothing. PTT-20261103-WA0001, Recording 12 and הקלטה חדשה 3 say nothing."""
    text = re.sub(r"\s+", " ", re.sub(r"[\u200e\u200f\u202a-\u202e_]", " ", re.sub(r"^00\d{6}-", "", name))).strip()
    return "" if MACHINE.fullmatch(text) else text


def lesson_number(name):
    """The number of a lesson in its name: שיעור מס 7, or a number at the start of the name."""
    text = re.sub(r"[\u200e\u200f]", "", name)
    found = re.search(r"(?:שיעור|שעור|חלק|פרק|lesson|shiur|class|part)\s*(?:מס(?:פר)?[׳'_.]*\s*)?#?\s*(\d{1,4})(?!\d)", text, re.I) or re.match(r"\s*(\d{1,4})(?!\d)(?![-./]\d)", text)
    return int(found[1]) if found else None
