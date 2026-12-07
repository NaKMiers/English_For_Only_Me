"""Turn word timings into dictation-ready SRT: one sentence per cue.

Pure Python (no model, no third-party import), so it is unit tested with the
plain standard library: python3 -m unittest tools/audio-srt/test_srt_builder.py
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# Sentence ends: . ? ! (and the ellipsis), optionally followed by closing
# quotes or brackets.
SENTENCE_END = re.compile(r"[.?!…][\"'”’)\]]*$")

# A trailing dot after these is not a sentence end ("Mr. Smith", "e.g. this").
ABBREVIATIONS = {
    "mr.", "mrs.", "ms.", "dr.", "prof.", "st.", "sr.", "jr.", "vs.",
    "etc.", "e.g.", "i.e.", "a.m.", "p.m.", "u.s.", "u.k.", "no.", "approx.",
}

# Lines that would be too long to type as one dictation sentence get split.
MAX_WORDS = 28
MAX_SECONDS = 12.0
# Breathing room after the last word so Replay does not clip its tail.
END_PAD_SECONDS = 0.15
# Words the recogniser was unsure about (transcribe mode only).
LOW_CONFIDENCE = 0.6


@dataclass(frozen=True)
class Word:
    text: str
    start: float
    end: float
    probability: float | None = None


@dataclass(frozen=True)
class Cue:
    start: float
    end: float
    text: str


def is_sentence_end(token: str) -> bool:
    clean = token.strip()

    if not SENTENCE_END.search(clean):
        return False

    return clean.lower().strip("\"'“”‘’()[]") not in ABBREVIATIONS


def _split_long(words: list[Word]) -> list[list[Word]]:
    """Split an over-long sentence, preferring the last comma in range."""
    chunks: list[list[Word]] = []
    current: list[Word] = []

    for word in words:
        current.append(word)
        too_long = (
            len(current) >= MAX_WORDS
            or current[-1].end - current[0].start >= MAX_SECONDS
        )

        if not too_long:
            continue

        comma = max(
            (i for i, w in enumerate(current[:-1]) if w.text.strip().endswith((",", ";", ":"))),
            default=-1,
        )

        if comma >= 2:
            chunks.append(current[: comma + 1])
            current = current[comma + 1 :]
        else:
            chunks.append(current)
            current = []

    if current:
        chunks.append(current)

    return chunks


def group_sentences(words: list[Word]) -> list[list[Word]]:
    """Group words into sentences, then split any that are too long."""
    sentences: list[list[Word]] = []
    current: list[Word] = []

    for word in words:
        if not word.text.strip():
            continue

        current.append(word)

        if is_sentence_end(word.text):
            sentences.append(current)
            current = []

    if current:
        sentences.append(current)

    return [chunk for sentence in sentences for chunk in _split_long(sentence)]


def join_words(words: list[Word]) -> str:
    """Whisper words carry their own leading space; normalise to one space."""
    text = "".join(word.text for word in words)

    return re.sub(r"\s+", " ", text).strip()


def build_cues(words: list[Word], audio_seconds: float | None = None) -> list[Cue]:
    """
    One cue per sentence. Starts at its first word, ends at its last word plus
    a little pad, never running into the next cue or past the audio.
    """
    groups = group_sentences(words)
    cues: list[Cue] = []

    for index, group in enumerate(groups):
        start = max(0.0, group[0].start)
        end = group[-1].end + END_PAD_SECONDS

        if index + 1 < len(groups):
            end = min(end, groups[index + 1][0].start)
        if audio_seconds is not None:
            end = min(end, audio_seconds)

        # A word with no measurable length still needs a playable window.
        end = max(end, start + 0.2)
        text = join_words(group)

        if text:
            cues.append(Cue(start=start, end=end, text=text))

    return cues


def format_timestamp(seconds: float) -> str:
    total_ms = max(0, round(seconds * 1000))
    hours, rest = divmod(total_ms, 3_600_000)
    minutes, rest = divmod(rest, 60_000)
    secs, ms = divmod(rest, 1000)

    return f"{hours:02}:{minutes:02}:{secs:02},{ms:03}"


def to_srt(cues: list[Cue]) -> str:
    blocks = [
        f"{i}\n{format_timestamp(cue.start)} --> {format_timestamp(cue.end)}\n{cue.text}\n"
        for i, cue in enumerate(cues, start=1)
    ]

    return "\n".join(blocks)


def low_confidence_words(words: list[Word], threshold: float = LOW_CONFIDENCE) -> list[Word]:
    """Words worth a second listen in a machine-transcribed draft."""
    return [
        word
        for word in words
        if word.probability is not None
        and word.probability < threshold
        and word.text.strip()
    ]


def review_report(words: list[Word]) -> str:
    lines = [
        f"{format_timestamp(word.start)}  {word.text.strip()}  ({word.probability:.2f})"
        for word in low_confidence_words(words)
    ]

    return "\n".join(lines) + ("\n" if lines else "")
