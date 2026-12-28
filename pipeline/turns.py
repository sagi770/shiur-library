"""From words with times and speakers to a text that people can read: a line for every few sentences, with the teacher marked.

The lines are short, so that a private part can be cut out without what was said next to it. The site joins them to paragraphs.

The teacher is the person who talks the most.
"""
import re
from collections import Counter

from pipeline.library import clock

SENTENCE_END = (".", "?", "!")


def smooth(words):
    """People rarely change in mid-sentence for a word or two, but the speaker model thinks so when several talk at once.

    The cheapest path through the words: going against the model costs up to 1 a word, a change of speaker costs little after the
    end of a sentence or a pause, and much inside a sentence. So a stray word joins its sentence, and a real reply stays.
    """
    people = sorted({w[3] for w in words})
    best = {p: 0.0 for p in people}
    back = []
    for i, (start, end, _, who) in enumerate(words):
        if i:
            before = words[i - 1]
            free = before[2].rstrip().endswith(SENTENCE_END) or start - before[1] > 0.8
            change = 0.35 if free else 2.3
            cheapest = min(best, key=best.get)
            step = {p: p if best[p] <= best[cheapest] + change else cheapest for p in people}
            best = {p: min(best[p], best[cheapest] + change) for p in people}
            back.append(step)
        against = 0.45 + min(0.55, (end - start) * 1.1)
        best = {p: best[p] + (0 if p == who else against) for p in people}
    path = [min(best, key=best.get)]
    for step in reversed(back):
        path.append(step[path[-1]])
    return [[a, b, text, who] for (a, b, text, _), who in zip(words, reversed(path))]


def talk_time(words):
    talk = Counter()
    for start, end, _, who in words:
        talk[who] += end - start
    return talk


def one_teacher(words):
    """The speaker model sometimes gives the teacher a new number in the middle of a lesson. It shows: from some minute on he isn't
    heard at all, and somebody who wasn't heard until then does most of the talking. Two stretches of five minutes like that make
    them one person."""
    main = talk_time(words).most_common(1)[0][0]
    windows = {}
    for start, end, _, who in words:
        windows.setdefault(int(start // 300), Counter())[who] += end - start
    instead = {}
    for at, talk in sorted(windows.items()):
        who, most = talk.most_common(1)[0]
        total = sum(talk.values())
        if who != main and most > 0.4 * total and talk[main] < 0.05 * total and total > 60:
            instead.setdefault(who, []).append(at)
    # somebody in the group who tells a long story was heard before it, next to the teacher; a new number was not
    before = lambda who, first: sum(talk[who] for at, talk in windows.items() if at < first - 1)
    also = {who for who, found in instead.items() if len(found) >= 2 and before(who, found[0]) < 15}
    return [[a, b, text, main if who in also else who] for a, b, text, who in words]


def long_enough(text):
    return text.endswith(SENTENCE_END) and len(text) > 120 or text.endswith(",") and len(text) > 240


def turns(words):
    """[start, speaker, text, end] for each line. A new one starts with another speaker, after a pause, and after enough words."""
    out = []
    for start, end, text, who in words:
        last = out[-1] if out else None
        if not last or who != last[1] or start - last[3] > 8 or long_enough(last[2]):
            out.append([start, who, text.strip(), end])
        else:
            last[2] += text if text.startswith(" ") else " " + text
            last[3] = end
    return out


def tidy(text):
    text = re.sub(r"(?<!\S)((?:\S+ ){0,5}\S+)(?: \1){5,}(?!\S)", r"\1 \1 \1", text)  # a loop of the speech model, or "לא לא לא לא לא לא"
    text = re.sub(r"(\d) ([.,:]\d)", r"\1\2", text)  # Whisper's word times split "2,000" and "יום-יום" in two
    text = re.sub(r"([\u05d0-\u05ea\d]) ([-.])(?=[\u05d0-\u05ea\d])", r"\1\2", text)
    text = re.sub(r"([\u05d0-\u05ea]) ?['׳](?![\u05d0-\u05ea]*['׳])", r"\1׳", text)
    return re.sub(r"([\u05d0-\u05ea])\"(?=[\u05d0-\u05ea])", r"\1״", text)


def as_text(words, teacher):
    """Lines like "[12:34] הרב: ...". The other people are numbers."""
    words = smooth(one_teacher(words))
    main = talk_time(words).most_common(1)[0][0]
    others = {who: n for n, who in enumerate((w for w in dict.fromkeys(w[3] for w in words) if w != main), 2)}
    return "".join(f"[{clock(start)}] {teacher if who == main else others[who]}: {tidy(text)}\n" for start, who, text, _ in turns(words))


def doubts(words, seconds):
    """Places where the transcript may be wrong: the same words again and again, a long silence, or very few words."""
    out = []
    plain = [re.sub(r"\W", "", w[2]) for w in words]
    i = 0
    while i < len(plain):
        for size in range(1, 7):
            unit, n = plain[i:i + size], 1
            while plain[i + n * size:i + (n + 1) * size] == unit:
                n += 1
            if n >= 6 and any(unit):
                out.append((words[i][0], f"\"{' '.join(unit)}\" {n} times in a row"))
                i += n * size - 1
                break
        i += 1
    edges = [(0, 0), *((w[0], w[1]) for w in words), (seconds, 0)]
    out += [(end, f"nothing until {clock(start)}") for (_, end), (start, _) in zip(edges, edges[1:]) if start - end > 60]
    counts = Counter(int(w[0] // 180) for w in words)
    out += [(k * 180, f"only {counts[k]} words in three minutes") for k in range(int(seconds // 180)) if counts[k] < 150]
    return sorted(out)
