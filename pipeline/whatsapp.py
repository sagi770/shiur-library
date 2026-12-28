"""Reads the text file of a WhatsApp export: when each recording was sent, and what people wrote around it.

The text itself never enters the library. What was written near a recording goes to work/hints/, which git ignores.
"""
import re
from datetime import datetime, timedelta

MARKS = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"))
DATE = r"(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),? (\d{1,2}):(\d\d)(?::(\d\d))?(?: ?([AaPp])\.? ?[Mm]\.?)?"
IPHONE = re.compile(rf"\[{DATE}\] (.*)")
ANDROID = re.compile(rf"{DATE} - (.*)")


def is_chat(names):
    """The text file of the export, if this list of file names has one."""
    texts = [n for n in names if n.lower().endswith(".txt")]
    return next((n for n in texts if n.rsplit("/", 1)[-1] == "_chat.txt" or "whatsapp" in n.lower()), None)


def read_chat(text):
    """The messages in their order: {time, who, text}."""
    rows = []
    for line in text.splitlines():
        line = line.translate(MARKS).replace("\u202f", " ").replace("\u00a0", " ")
        found = IPHONE.fullmatch(line) or ANDROID.fullmatch(line)
        if found:
            rows.append([list(found.groups()[:7]), found[8]])
        elif rows:
            rows[-1][1] += "\n" + line
    first = day_first(rows)
    out = []
    for (a, b, c, hour, minute, second, half), rest in rows:
        year, month, day = (a, b, c) if len(a) == 4 else (c, b, a) if first else (c, a, b)
        hour = int(hour) % 12 + (12 if half in "Pp" else 0) if half else int(hour)
        try:
            time = datetime(int(year) + (2000 if len(year) == 2 else 0), int(month), int(day), hour, int(minute), int(second or 0))
        except ValueError:
            continue
        who, colon, said = rest.partition(": ")
        out.append({"time": time, "who": who if colon else "", "text": said if colon else rest})
    return out


def day_first(rows):
    """Is it 5.11 or 11/5? A number above 12 settles it. Where there is none, the dates have to go forward."""
    pairs = [(int(d[0]), int(d[1]), int(d[2])) for d, _ in rows if len(d[0]) < 4]
    if any(a > 12 for a, _, _ in pairs):
        return True
    if any(b > 12 for _, b, _ in pairs):
        return False
    backwards = lambda order: sum(x > y for x, y in zip(order, order[1:]))
    return backwards([(c, b, a) for a, b, c in pairs]) <= backwards([(c, a, b) for a, b, c in pairs])


def find_recordings(messages, names):
    """The message that brought each of these files: {file name: its place in the list of messages}."""
    out = {}
    plain = {name.rsplit("/", 1)[-1].translate(MARKS): name for name in names}
    for i, message in enumerate(messages):
        for short, name in plain.items():
            if name not in out and short in message["text"]:
                out[name] = i
    return out


def hint(messages, at, others, hours=24):
    """What people wrote from an hour before a recording until the next one, at most a day later."""
    sent = messages[at]["time"]
    stop = min([messages[i]["time"] for i in others if i > at], default=sent + timedelta(hours=hours))
    near = [m for i, m in enumerate(messages) if sent - timedelta(hours=1) <= m["time"] <= min(stop, sent + timedelta(hours=hours)) and i not in others]
    return "\n\n".join(f"{m['time']:%d.%m.%Y %H:%M} {m['who']}: {m['text']}" for m in near if m["who"])[:60000]
