# audio-srt

Local tool: audio files in, dictation SRT out (one sentence per cue). Then
upload the SRT in admin, under the audio lesson's captions.

## Two modes, picked per file

| Next to `story.mp3`  | Mode       | Words                      | Timings      |
| -------------------- | ---------- | -------------------------- | ------------ |
| `story.txt` (script) | align      | exactly your text          | from Whisper |
| nothing              | transcribe | Whisper's guess, review it | from Whisper |

Align is the accurate one: put the script in `story.txt` whenever you have
it. A transcribed draft gets about one word wrong in every 20 to 50; the
words Whisper was unsure about are listed in `story.review.txt` with their
time, so you know where to listen.

## Run

From the repo root. The first run creates the tool's own Python 3.12 env
(`tools/audio-srt/.venv`, about 3 GB with PyTorch) and the first model load
downloads the Whisper `turbo` weights (about 1.6 GB).

```bash
bun run srt -- ~/Audio/lessons
bun run srt -- story.mp3 interview.m4a --force
bun run srt -- --help
```

- A file that already has an `.srt` is skipped unless `--force`.
- Files run one at a time on the GPU. It needs 3.5 GB of free GPU memory;
  otherwise it falls back to the CPU (slow) or use `--device cpu`.
- `--model large-v3` is a little more accurate for drafts, slower, and
  needs more GPU memory.

## Tests

The sentence grouping and SRT writing need no install:

```bash
python3 -m unittest discover -s tools/audio-srt
```
