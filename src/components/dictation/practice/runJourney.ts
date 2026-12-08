/** Where the learner is in this lesson's run, for the cheer and the mascot. */
export type RunStage =
  'start' | 'warmup' | 'rolling' | 'halfway' | 'almost' | 'done'

export function runPercent(done: number, total: number) {
  if (total <= 0) return 0

  return Math.min(100, Math.max(0, Math.floor((done / total) * 100)))
}

/**
 * The run's stage. The last stretch counts in sentences, not percent: "3 to
 * go" lands on a short lesson and a long one alike (at least 3, or a tenth).
 */
export function pickRunStage(done: number, total: number): RunStage {
  if (total <= 0 || done <= 0) return 'start'
  if (done >= total) return 'done'

  const left = total - done

  if (left <= Math.max(3, Math.ceil(total * 0.1))) return 'almost'

  const percent = runPercent(done, total)

  if (percent < 25) return 'warmup'
  if (percent < 50) return 'rolling'

  return 'halfway'
}

/** The one picture shown with each stage's line. */
export const RUN_STAGE_EMOJI: Record<RunStage, string> = {
  start: '🎧',
  warmup: '🌱',
  rolling: '🎶',
  halfway: '🚀',
  almost: '🔥',
  done: '🏆',
}
