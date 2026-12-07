"""Make dictation SRT files from audio, on this machine.

For each audio file (mp3, m4a, wav, ...):
  - if a transcript `<name>.txt` sits next to it, ALIGN that exact text to the
    audio: the words are yours (100% right), only the timings come from the
    model. Use this whenever you have the script.
  - otherwise TRANSCRIBE: the model writes the words too. That is a draft
    (expect a wrong word every 20-50): listen and fix before uploading.
    Unsure words go to `<name>.review.txt` with their time.
Writes `<name>.srt` next to the audio, one sentence per cue.

Run from the repo root (first run installs the tool's own Python env):
  bun run srt -- path/to/audio-or-folder [more paths] [--force]
  bun run srt -- --help
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

from srt_builder import Word, build_cues, review_report, to_srt

AUDIO_EXTENSIONS = {".mp3", ".m4a", ".wav", ".flac", ".ogg", ".aac", ".opus", ".webm"}
# The machine guard: whisper turbo in fp16 needs about 3 GB of VRAM; leave
# headroom for the desktop and anything else on the GPU.
MIN_FREE_VRAM_GB = 3.5
MAX_CPU_THREADS = 8


def find_audio(paths: list[str]) -> list[Path]:
    found: list[Path] = []

    for raw in paths:
        path = Path(raw).expanduser()

        if path.is_dir():
            found.extend(
                sorted(p for p in path.iterdir() if p.suffix.lower() in AUDIO_EXTENSIONS)
            )
        elif path.is_file() and path.suffix.lower() in AUDIO_EXTENSIONS:
            found.append(path)
        else:
            print(f"skip: {path} (not an audio file or folder)", file=sys.stderr)

    return found


def audio_seconds(path: Path) -> float | None:
    try:
        output = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
            capture_output=True,
            check=True,
            text=True,
        ).stdout
        return float(json.loads(output)["format"]["duration"])
    except (OSError, subprocess.CalledProcessError, KeyError, ValueError):
        return None


def pick_device(requested: str) -> str:
    import torch

    torch.set_num_threads(min(MAX_CPU_THREADS, os.cpu_count() or 1))

    if requested == "cpu":
        return "cpu"
    if not torch.cuda.is_available():
        if requested == "cuda":
            sys.exit("CUDA is not available. Run with --device cpu.")
        return "cpu"

    free_bytes, _ = torch.cuda.mem_get_info()
    free_gb = free_bytes / 1024**3

    if free_gb < MIN_FREE_VRAM_GB:
        message = (
            f"Only {free_gb:.1f} GB of GPU memory is free (needs {MIN_FREE_VRAM_GB} GB). "
            "Close other GPU work, or run with --device cpu (slower)."
        )
        if requested == "cuda":
            sys.exit(message)
        print(f"{message} Using the CPU.", file=sys.stderr)
        return "cpu"

    return "cuda"


def to_words(result) -> list[Word]:
    return [
        Word(
            text=word.word,
            start=float(word.start),
            end=float(word.end),
            probability=None if word.probability is None else float(word.probability),
        )
        for word in result.all_words()
    ]


def process(model, audio: Path, *, force: bool, language: str) -> str:
    srt_path = audio.with_suffix(".srt")
    review_path = audio.with_suffix(".review.txt")
    transcript_path = audio.with_suffix(".txt")

    if srt_path.exists() and not force:
        return f"skip   {audio.name} (has {srt_path.name}; --force to redo)"

    if transcript_path.exists():
        text = " ".join(transcript_path.read_text(encoding="utf-8").split())

        if not text:
            return f"error  {audio.name}: {transcript_path.name} is empty"

        result = model.align(str(audio), text, language=language)

        if result is None:
            return f"error  {audio.name}: could not align {transcript_path.name} to the audio"

        mode = "aligned"
        words = to_words(result)
        review = ""
    else:
        result = model.transcribe(str(audio), language=language, word_timestamps=True)
        mode = "draft"
        words = to_words(result)
        review = review_report(words)

    cues = build_cues(words, audio_seconds(audio))

    if not cues:
        return f"error  {audio.name}: no speech found"

    srt_path.write_text(to_srt(cues), encoding="utf-8")

    if review:
        review_path.write_text(review, encoding="utf-8")
    elif review_path.exists():
        review_path.unlink()

    note = f", {review.count(chr(10))} words to check in {review_path.name}" if review else ""

    return f"{mode:<8}{audio.name} -> {srt_path.name} ({len(cues)} sentences{note})"


def main() -> None:
    parser = argparse.ArgumentParser(
        description=(
            "Make dictation SRT files from audio. With <name>.txt next to the "
            "audio, its exact text is aligned (recommended); without, the "
            "words are transcribed as a draft to review."
        )
    )
    parser.add_argument("paths", nargs="+", help="audio files and/or folders")
    parser.add_argument("--force", action="store_true", help="redo files that already have an .srt")
    parser.add_argument("--model", default="turbo", help="whisper model (default: turbo; large-v3 is slower, needs more GPU memory)")
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    parser.add_argument("--language", default="en")
    args = parser.parse_args()

    audio_files = find_audio(args.paths)

    if not audio_files:
        sys.exit("No audio files found.")

    import stable_whisper

    device = pick_device(args.device)
    print(f"loading {args.model} on {device} ...", file=sys.stderr)
    model = stable_whisper.load_model(args.model, device=device)

    failed = 0

    # One file at a time: one GPU job, never a fan-out (machine guard).
    for audio in audio_files:
        try:
            line = process(model, audio, force=args.force, language=args.language)
        except Exception as error:  # keep going: one bad file must not stop the batch
            line = f"error  {audio.name}: {error}"

        failed += line.startswith("error")
        print(line)

    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
