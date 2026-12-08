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

## Getting the script text

Each part folder under `tools/audios/camN/test-T/part-P/` has an empty
`<id>.txt` next to its audio. Fill them from dailydictation.com:

```bash
bun run transcripts -- cam21 --dry-run   # which lesson URL each part maps to
bun run transcripts -- cam21             # write the transcripts of cam 21
```

It only fills empty `.txt` files (`--force` redoes the others). If a lesson
fails it saves the page to `tools/audios/.debug/<id>.html` and `.png`.

## Uploading the lessons

Once a part folder has its `.mp3`, `.srt` and `<id>.name.txt` (the lesson
title), upload them to the dictation catalog. The mp3 goes to Cloudinary, the
lesson and its captions to the database in `.env`, and the lesson into its
"Cam N" section of the IELTS Listening topic:

```bash
bun run dictation:upload-audio -- cam21           # dry run: shows the plan
bun run dictation:upload-audio -- cam21 --apply   # upload for real
bun run dictation:upload-audio -- recent --apply  # the Recent Actual Test folders
```

It is safe to re-run: a lesson with the same title in the same section is
skipped. A section that does not exist yet is created ("Cam N", or the folder's
name for a Recent Actual Test folder).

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
