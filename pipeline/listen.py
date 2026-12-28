"""Speech to text on this computer. Nothing is sent anywhere: the models come down once, and then it works without a network.

A Mac with Apple silicon: Whisper that ivrit.ai trained on Hebrew, and a model of NVIDIA that says who is talking, both on the GPU (MLX).
Any other computer: the same Whisper through faster-whisper, on an NVIDIA card or on the processor. It doesn't tell the speakers apart.
"""
import os
import platform
import shutil
import subprocess
import sys
from functools import cache
from pathlib import Path

APPLE = sys.platform == "darwin" and platform.machine() == "arm64"
MODELS = {  # a fixed version of each, so that a change over there changes nothing here
    "words": ("mlx-community/ivrit-ai-whisper-large-v3-turbo-mlx", "53ad8c6cd8b32eb0303f093a404ae13c1b1d567f"),
    "people": ("mlx-community/Nemotron-3-Diarization", "59ed2dbfc1346dcea9d423c71306a3a2499c568f"),
    "speech": ("mlx-community/silero-vad", "7bc17f22d3c0451bd3a6cd71e759b009271ff49a"),
    "words-ct2": ("ivrit-ai/whisper-large-v3-turbo-ct2", "72ad623a37947395efcc3933132353790e5a12f5"),
}
RATE = 16000
FRAMES = 100  # rows per second in the answer of the speaker model
PAD = 0.3  # seconds kept around speech
MERGE_GAP = 2.0  # shorter pauses are not cut out
LONG_PAUSE = 5.0  # starts a new segment
SENTENCE_END = (".", "?", "!")
# Whisper redoes a passage at random when its text looks like a loop. The usual limit, 2.4, is set for English: ordinary Hebrew
# measures 2.1 and at times passes it, and then good text was replaced by nonsense. Real loops measure 3 and more.
LOOPED = 2.8
# the decoder heads of the turbo model that follow the audio, for the times of words (published with the original model)
ALIGNMENT_HEADS = [[2, 4], [2, 11], [3, 3], [3, 6], [3, 11], [3, 14]]
INVISIBLE = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"))


@cache
def model(name):
    """The folder of a model. The first time it is downloaded from Hugging Face."""
    if own := os.environ.get("SHIUR_MODELS"):  # a folder with the models, for a computer without a network
        return Path(own).expanduser() / name
    from huggingface_hub import snapshot_download
    from huggingface_hub.errors import LocalEntryNotFoundError

    repo, revision = MODELS[name]
    try:
        return Path(snapshot_download(repo, revision=revision, local_files_only=True))
    except LocalEntryNotFoundError:
        print(f"downloading the model {repo}, once", flush=True)
        return Path(snapshot_download(repo, revision=revision))


def load_audio(path):
    import numpy as np

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        sys.exit("ffmpeg is missing")
    done = subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], capture_output=True)
    if done.returncode or not done.stdout:
        errors = done.stderr.decode(errors="replace").strip().splitlines()
        raise ValueError(errors[-1] if errors else "no sound in this file")
    return np.frombuffer(done.stdout, np.int16).astype(np.float32) / 32768


# ---- Apple silicon


@cache
def listener(name):
    from mlx_audio.vad import load

    return load(model(name), strict=True)


def find_voices(audio):
    """How likely each of up to eight people is to be talking: a row for each 1/100 second, a column for each person."""
    import mlx.core as mx
    import numpy as np

    return np.array(listener("people").generate(audio).speaker_probs.astype(mx.float32))


def merge(stamps, duration):
    """Times of speech as [start, end] spans, a little wider, and joined over short pauses."""
    spans = []
    for start, end in stamps:
        start, end = max(0.0, start - PAD), min(duration, end + PAD)
        if spans and start - spans[-1][1] < MERGE_GAP:
            spans[-1][1] = end
        else:
            spans.append([start, end])
    return spans


def find_speech(voices, audio):
    """The spans that Whisper should hear. It invents sentences in silence and in music, so long pauses are cut out first."""
    import numpy as np

    duration = len(audio) / RATE
    talking = voices.max(axis=1) > 0.5
    stamps = (np.flatnonzero(np.diff(talking, prepend=False, append=False)) / FRAMES).reshape(-1, 2).tolist()
    spans = merge(stamps, duration)
    # with more than eight people the speaker model leaves some out, so nothing is cut before a second model has listened
    for start, end in zip([0.0] + [end for _, end in spans], [start for start, _ in spans] + [duration]):
        pause = listener("speech").generate(audio[int(start * RATE):int(end * RATE)])
        stamps += [[start + s["start"] / RATE, start + s["end"] / RATE] for s in pause.timestamps]
    return merge(sorted(stamps), duration)


def recognise(audio, spans):
    """The words, each with its start, its end and its text.

    Whisper hears the spans joined into one recording. Given them one by one it fills up the last seconds of each with noise, and
    invents words there. A list of names and terms as a hint was tried too, and it made whole sentences disappear.
    """
    import mlx.core as mx
    import mlx_whisper
    import numpy as np
    from mlx_whisper.transcribe import ModelHolder

    folder = str(model("words"))
    mx.set_cache_limit(10**9)  # the times of words would otherwise fill the memory with buffers that nobody needs
    ModelHolder.get_model(folder, mx.float16).set_alignment_heads(np.array(ALIGNMENT_HEADS))
    speech = np.concatenate([audio[int(start * RATE):int(end * RATE)] for start, end in spans])
    joined_at = np.cumsum([0.0] + [end - start for start, end in spans[:-1]])  # where each span begins in it
    result = mlx_whisper.transcribe(speech, path_or_hf_repo=folder, language="he", verbose=None,
                                    condition_on_previous_text=False,  # or one repeated line can run on for minutes
                                    compression_ratio_threshold=LOOPED, word_timestamps=True)
    words = []
    for word in (w for segment in result["segments"] for w in segment["words"]):
        text = word["word"].translate(INVISIBLE)
        n = np.searchsorted(joined_at, (word["start"] + word["end"]) / 2, side="right") - 1
        shift = spans[n][0] - joined_at[n]
        start, end = np.clip([word["start"] + shift, word["end"] + shift], *spans[n]).tolist()
        if text.strip():
            words.append((start, end, text))
    return words


def name_people(words, voices):
    """The speaker of every word, as numbers from 1 in the order in which they first talk."""
    import numpy as np

    total = np.vstack([np.zeros(voices.shape[1]), voices.cumsum(axis=0, dtype=np.float64)])
    first = np.array([int(start * FRAMES) for start, _, _ in words]).clip(0, len(voices) - 1)
    last = np.array([int(end * FRAMES) + 1 for _, end, _ in words]).clip(first + 1, len(voices))
    share = (total[last] - total[first]) / (last - first)[:, None]  # of the word's time, for each person
    share[share < 0.1] = 0
    who = share.argmax(axis=1).tolist()
    for i in range(1, len(who)):
        if not share[i].any():  # nobody was heard: still the same person
            who[i] = who[i - 1]
    ends = [text.endswith(SENTENCE_END) for _, _, text in words]
    for i in range(1, len(who)):
        if who[i] != who[i - 1] and not ends[i - 1]:  # a change one word away from the end of a sentence belongs there
            if i > 1 and ends[i - 2]:
                who[i - 1] = who[i]
            elif ends[i]:
                who[i] = who[i - 1]
    order = list(dict.fromkeys(who))
    return [order.index(person) + 1 for person in who]


def on_apple(audio):
    voices = find_voices(audio)
    spans = find_speech(voices, audio)
    words = recognise(audio, spans) if spans else []
    return [[round(a, 2), round(b, 2), text, who] for (a, b, text), who in zip(words, name_people(words, voices) if words else [])]


# ---- Windows, Linux and older Macs


@cache
def whisper():
    import ctranslate2
    from faster_whisper import WhisperModel

    card = ctranslate2.get_cuda_device_count() > 0
    return WhisperModel(str(model("words-ct2")), device="cuda" if card else "cpu", compute_type="float16" if card else "int8")


def on_others(audio):
    segments, _ = whisper().transcribe(audio, language="he", word_timestamps=True, vad_filter=True,
                                       condition_on_previous_text=False, compression_ratio_threshold=LOOPED)
    return [[round(w.start, 2), round(w.end, 2), w.word.translate(INVISIBLE), 0] for s in segments for w in s.words if w.word.strip()]


def listen(path):
    """(seconds, [[start, end, word, speaker], ...]). The speaker is 0 where nobody can tell."""
    audio = load_audio(path)
    return round(len(audio) / RATE, 1), (on_apple if APPLE else on_others)(audio)
