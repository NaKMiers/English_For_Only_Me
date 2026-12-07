"""Run: python3 -m unittest discover -s tools/audio-srt (no installs needed)."""

import unittest

from srt_builder import (
    Word,
    build_cues,
    format_timestamp,
    group_sentences,
    is_sentence_end,
    join_words,
    low_confidence_words,
    review_report,
    to_srt,
)


def words(text: str, start: float = 0.0, step: float = 0.4, probability=None):
    """Whisper-style words: leading spaces, evenly timed."""
    out = []
    for index, token in enumerate(text.split()):
        begin = start + index * step
        out.append(Word(f" {token}", begin, begin + step * 0.9, probability))
    return out


class SentenceEndTest(unittest.TestCase):
    def test_ends(self):
        for token in ["day.", "why?", "Stop!", "said.\"", "end.)", "wait…"]:
            self.assertTrue(is_sentence_end(token), token)

    def test_not_ends(self):
        for token in ["Mr.", "Dr.", "e.g.", "U.S.", "hello,", "word"]:
            self.assertFalse(is_sentence_end(token), token)


class GroupTest(unittest.TestCase):
    def test_one_group_per_sentence(self):
        groups = group_sentences(words("Hello there. How are you? Fine!"))
        self.assertEqual(
            [join_words(group) for group in groups],
            ["Hello there.", "How are you?", "Fine!"],
        )

    def test_abbreviation_does_not_split(self):
        groups = group_sentences(words("Mr. Smith arrived late. He sat down."))
        self.assertEqual(
            [join_words(group) for group in groups],
            ["Mr. Smith arrived late.", "He sat down."],
        )

    def test_trailing_words_without_punctuation_are_kept(self):
        groups = group_sentences(words("This has no end"))
        self.assertEqual([join_words(g) for g in groups], ["This has no end"])

    def test_long_sentence_splits_at_a_comma(self):
        text = " ".join(["word"] * 20) + ", " + " ".join(["more"] * 15) + "."
        groups = group_sentences(words(text, step=0.2))
        self.assertEqual(len(groups), 2)
        self.assertTrue(join_words(groups[0]).endswith(","))
        self.assertTrue(join_words(groups[1]).endswith("."))

    def test_long_sentence_without_comma_still_splits(self):
        groups = group_sentences(words(" ".join(["go"] * 40) + ".", step=0.2))
        self.assertGreater(len(groups), 1)
        self.assertTrue(all(len(group) <= 28 for group in groups))

    def test_blank_words_are_dropped(self):
        groups = group_sentences([Word(" ", 0, 0.1), *words("Hi.")])
        self.assertEqual([join_words(g) for g in groups], ["Hi."])


class CueTest(unittest.TestCase):
    def test_cues_never_overlap_and_stay_in_the_audio(self):
        spoken = words("One two. Three four.", step=0.5)
        cues = build_cues(spoken, audio_seconds=1.95)

        self.assertEqual([cue.text for cue in cues], ["One two.", "Three four."])
        self.assertLessEqual(cues[0].end, cues[1].start)
        self.assertLessEqual(cues[1].end, 1.95)

    def test_pad_after_the_last_word(self):
        cues = build_cues([Word(" Hi.", 1.0, 1.5)])
        self.assertAlmostEqual(cues[0].end, 1.65)

    def test_a_zero_length_word_still_gets_a_window(self):
        cues = build_cues([Word(" Hi.", 2.0, 2.0)], audio_seconds=2.0)
        self.assertGreaterEqual(cues[0].end - cues[0].start, 0.2)

    def test_no_words_no_cues(self):
        self.assertEqual(build_cues([]), [])


class SrtTest(unittest.TestCase):
    def test_timestamp(self):
        self.assertEqual(format_timestamp(0), "00:00:00,000")
        self.assertEqual(format_timestamp(3725.4567), "01:02:05,457")
        self.assertEqual(format_timestamp(-1), "00:00:00,000")

    def test_srt_blocks(self):
        srt = to_srt(build_cues(words("Hello there. Bye.", step=0.5)))
        self.assertEqual(
            srt,
            "1\n00:00:00,000 --> 00:00:01,000\nHello there.\n\n"
            "2\n00:00:01,000 --> 00:00:01,600\nBye.\n",
        )


class ReviewTest(unittest.TestCase):
    def test_lists_unsure_words_only(self):
        spoken = [
            Word(" sure", 0.0, 0.4, 0.95),
            Word(" maybe", 1.0, 1.4, 0.31),
            Word(" aligned", 2.0, 2.4, None),
        ]
        self.assertEqual([w.text for w in low_confidence_words(spoken)], [" maybe"])
        self.assertEqual(review_report(spoken), "00:00:01,000  maybe  (0.31)\n")
        self.assertEqual(review_report(spoken[:1]), "")


if __name__ == "__main__":
    unittest.main()
