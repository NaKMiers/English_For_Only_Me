'use client'

import { Headphones, Play, ScrollText } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { InlineNotice } from '@/components/common/InlineNotice'
import {
  useClientOutbox,
  useOutboxOwnerKey,
} from '@/components/common/OutboxOwnerProvider'
import { DictationControls } from '@/components/dictation/DictationControls'
import { DictationFullTranscript } from '@/components/dictation/DictationFullTranscript'
import { DictationPracticeHeader } from '@/components/dictation/DictationPracticeHeader'
import { DictationTranslation } from '@/components/dictation/DictationTranslation'
import { DictationMediaPlayer } from '@/components/dictation/DictationMediaPlayer'
import {
  PracticeFinish,
  type PracticeNextVideo,
} from '@/components/dictation/practice/PracticeFinish'
import { AudioRunJourney } from '@/components/dictation/practice/AudioRunJourney'
import { PracticeProgressStrip } from '@/components/dictation/practice/PracticeProgressStrip'
import { ReviewEnd } from '@/components/dictation/practice/ReviewEnd'
import { EmptyState } from '@/components/journey/EmptyState'
import { topicStepLine } from '@/components/dictation/practice/topicStep'
import {
  GuidedAnswerInput,
  type GuidedStatus,
} from '@/components/dictation/GuidedAnswerInput'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ActionButton } from '@/components/ui/ActionButton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { QuickVocabWordButton } from '@/components/vocabulary/QuickVocabLookup'
import { useMessages } from '@/i18n/client'
import { format } from '@/i18n/format'
import type { OutboxEnqueueInput } from '@/lib/sync/outbox'
import { cn } from '@/lib/utils'
import {
  autoCorrectAnswer,
  buildCharCorrection,
  buildDictationCorrection,
  createLocalDictationAttempt,
  type CharCorrectionResult,
} from '@/modules/dictation/correction'
import { isAudioLesson } from '@/modules/dictation/mediaKind'
import type { PlayerController } from '@/modules/dictation/player/playerController'
import type { VideoTopicRecord } from '@/modules/dictation/practice/topicRecord'
import {
  buildAttemptWrite,
  buildCompletionWrite,
  buildCursorWrite,
  buildPreferencesWrite,
  readAttemptWriteResult,
  readSessionFromWriteResult,
} from '@/modules/dictation/practice/practiceSync'
import {
  applyAttemptToProgress,
  type SegmentProgress,
} from '@/modules/dictation/practice/segmentProgress'
import {
  getSessionStartRetryDelayMs,
  isRetryableSessionStartError,
} from '@/modules/dictation/practice/sessionStartRetry'
import type {
  DictationPracticeSegment,
  PracticeTranslationTrack,
} from '@/modules/dictation/practice/types'
import {
  readDictationAnswerDrafts,
  useDictationPreferences,
  writeDictationAnswerDrafts,
  type DictationPracticePreferences,
} from '@/modules/dictation/preferences/dictationPreferences'
import { useDictationShortcuts } from '@/modules/dictation/preferences/shortcuts'
import { resolveSegmentTranslation } from '@/modules/dictation/translations/segmentTranslation'
import type {
  DictationAttemptAction,
  DictationAttemptApiRecord,
  DictationSessionApiRecord,
  DictationVideoApiRecord,
} from '@/modules/dictation/types'
import {
  getDictationTranslationTrackApi,
  startOrResumeDictationSessionApi,
} from '@/requests/dictationSessionsApi'

type PracticeVideo = Pick<
  DictationVideoApiRecord,
  | 'audioUrl'
  | 'durationSeconds'
  | 'id'
  | 'level'
  | 'sourceType'
  | 'title'
  | 'youtubeVideoId'
> & { topicId?: string | null }

/**
 * Review mode (`?segment=` from the review queue): one weak sentence, the
 * session that recorded it reused as it is (never moved or finished), then a
 * small end that leads to the next due sentence.
 */
export interface PracticeReview {
  /** Other sentences still due after this one. */
  left: number
  /** The next due sentence's deep link, or the queue. */
  nextHref: string
  segmentId: string
  /** The session of the sentence's last attempt; review attempts go there. */
  sessionId: string
}

interface Props {
  completions: number
  initialSession: DictationSessionApiRecord | null
  /** The opening translation language; others load when picked. */
  initialTranslationTrack: PracticeTranslationTrack | null
  /** The next video of this topic for the finish screen's next stop. */
  nextVideo?: PracticeNextVideo | null
  review?: PracticeReview | null
  segments: DictationPracticeSegment[]
  /** The video's topic on the journey, for the finish screen's step. */
  topicRecord?: VideoTopicRecord | null
  translationLanguages: string[]
  video: PracticeVideo
}

type SessionWriteKind = 'attempt' | 'completion' | 'cursor' | 'preferences'

/**
 * One pass through the video. Repeat (or Rewind after Finish) starts a new
 * run; writes queued for the old run keep resolving against the old run's
 * session, so its completion never waits on the new run's session start.
 */
interface PracticeRun {
  // The previous run's completion. This run's session start waits on it, or
  // the server would resume the session that completion is about to close.
  gate: Promise<void>
  request: Promise<DictationSessionApiRecord> | null
  session: DictationSessionApiRecord | null
}

interface FailedSessionWrite {
  kind: SessionWriteKind
  retry: () => void
  run: PracticeRun
  status: number
}

// Drafts are written to localStorage at most this often while typing.
const DRAFT_WRITE_DEBOUNCE_MS = 300
// Results waits for queued writes, but never strands the learner on a dead
// connection: past this the outbox keeps delivering in the background.
const RESULTS_SAVE_TIMEOUT_MS = 8_000

function clampIndex(index: number, total: number) {
  if (total <= 0) return 0

  return Math.min(Math.max(index, 0), total - 1)
}

function getInitialPreferences(
  session: DictationSessionApiRecord | null
): Partial<DictationPracticePreferences> {
  if (!session) return {}

  return {
    isVideoHidden: session.isVideoHidden,
    playbackSpeed: session.playbackSpeed,
    showShortcuts: session.showShortcuts,
  }
}

function toProgressMap(
  segments: DictationPracticeSegment[]
): Record<string, SegmentProgress> {
  return Object.fromEntries(
    segments.map(segment => [
      segment.id,
      {
        attemptCount: segment.attemptCount,
        attemptStatus: segment.attemptStatus,
        lastAttemptAt: segment.lastAttemptAt,
      },
    ])
  )
}

function resolveTrackTranslation(
  track: PracticeTranslationTrack,
  segment: Pick<DictationPracticeSegment, 'endMs' | 'id' | 'startMs'>
) {
  const override = track.overrides[segment.id]

  return resolveSegmentTranslation({
    cues: track.cues,
    language: track.language,
    segment: {
      endMs: segment.endMs,
      startMs: segment.startMs,
      translations: override ? { [track.language]: override } : undefined,
    },
  })
}

function toErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    return crypto.randomUUID()

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

// Video size maps to how the video/tabs row splits. small/normal/large change
// the two-column ratio on lg; max drops to a single column so the video spans
// the full row and the tabs sit beneath it.
const VIDEO_GRID_CLASS_NAME: Record<string, string> = {
  small: 'lg:grid-cols-[minmax(0,0.75fr)_minmax(300px,1.25fr)]',
  normal: 'lg:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)]',
  large: 'lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.7fr)]',
  max: 'grid-cols-1',
}

const PRACTICE_TAB_TRIGGER_CLASS_NAME =
  'border-line text-ink-soft bg-surface hover:bg-tint focus-visible:ring-brand/35 data-active:bg-brand! data-active:text-surface! !h-auto min-h-8 flex-1 rounded-control border px-2.5 py-1 font-sans text-xs font-normal transition-all after:hidden sm:flex-none'

export function DictationPracticeShell({
  completions,
  initialSession,
  initialTranslationTrack,
  nextVideo = null,
  review: reviewProp = null,
  segments,
  topicRecord = null,
  translationLanguages,
  video,
}: Props) {
  const t = useMessages()
  const text = t.dictation.practice
  const router = useRouter()
  const outbox = useClientOutbox()
  const ownerKey = useOutboxOwnerKey()
  // When set, a leave-confirmation modal is open for this pending in-app
  // destination (the learner clicked a link mid-practice).
  const [pendingLeaveHref, setPendingLeaveHref] = useState<string | null>(null)
  const reviewIndex = reviewProp
    ? segments.findIndex(segment => segment.id === reviewProp.segmentId)
    : -1
  // A sentence missing from this transcript opens normal practice, so the
  // screen and the attempts agree on the mode.
  const review = reviewIndex >= 0 ? reviewProp : null
  const isReview = review !== null
  // Review mode ends after its one sentence; `passed` says whether it left
  // the queue.
  const [reviewEnd, setReviewEnd] = useState<{ passed: boolean } | null>(null)
  const [session, setSession] = useState(initialSession)
  // The current run, read by queued writes, which run after a render or two.
  const runRef = useRef<PracticeRun>({
    gate: Promise.resolve(),
    request: null,
    session: initialSession,
  })
  const [selectedLanguage, setSelectedLanguage] = useState(
    () => initialTranslationTrack?.language ?? translationLanguages[0] ?? ''
  )
  const [translationTracks, setTranslationTracks] = useState<
    Record<string, PracticeTranslationTrack>
  >(() =>
    initialTranslationTrack
      ? { [initialTranslationTrack.language]: initialTranslationTrack }
      : {}
  )
  const [translationError, setTranslationError] = useState<string | null>(null)
  // The picked language, for fetches that settle after the learner moved on.
  const selectedLanguageRef = useRef(selectedLanguage)
  const translationRequestsRef = useRef(new Set<string>())
  const [sessionMode, setSessionMode] = useState<'resume' | 'start' | null>(
    initialSession ? 'resume' : null
  )
  const [sessionError, setSessionError] = useState<string | null>(null)
  // The session start is retrying after a network failure; queued writes wait.
  const [isSessionStartRetrying, setIsSessionStartRetrying] = useState(false)
  // Writes the server refused (4xx) or that never got a session, kept so the
  // learner can retry them instead of losing them silently.
  const failedWritesRef = useRef(new Map<string, FailedSessionWrite>())
  const [failedWriteCount, setFailedWriteCount] = useState(0)
  const [isSavingResults, setIsSavingResults] = useState(false)
  // Bumped by each Results open and by Repeat / Rewind, so a save wait that
  // outlives the learner moving on does not navigate them away.
  const resultsRequestIdRef = useRef(0)
  const [draftNotice, setDraftNotice] = useState<string | null>(null)
  const [vocabLookupError, setVocabLookupError] = useState<string | null>(null)
  const [showAnswerWords, setShowAnswerWords] = useState(false)
  const [currentAttempt, setCurrentAttempt] =
    useState<DictationAttemptApiRecord | null>(null)
  // Char-level correction is captured at Check time and frozen, so rewriting the
  // draft to the corrected prefix (caretValue) does not re-run the alignment and
  // move the boundary underneath the learner.
  const [charCorrection, setCharCorrection] =
    useState<CharCorrectionResult | null>(null)
  const [hasStarted, setHasStarted] = useState(false)
  // Show the finish screen on load for a video that is already completed and has
  // no in-progress work to resume: completed before (completions > 0) AND no
  // active session mid-way (currentSegmentOrder past sentence 1). A finished
  // video has no 'active' session, so initialSession is null there. This covers
  // cases 4/5/7/8 (re-entering a done video shows Done, not Restart/Start).
  const [isCompleted, setIsCompleted] = useState(
    () =>
      !isReview &&
      completions > 0 &&
      (initialSession?.currentSegmentOrder ?? 0) === 0
  )
  // The finish screen counts "written right" only for a run this visit
  // covered from its first sentence: not for a video done on load, nor for
  // a resumed run (earlier sentences were passed in another visit).
  const [completedOnLoad, setCompletedOnLoad] = useState(isCompleted)
  // Whether this run's video was finished before it started (an earlier
  // visit, or an earlier run of this visit): a replay adds 0 to the topic.
  const [runWasFinishedBefore, setRunWasFinishedBefore] = useState(
    completions > 0
  )
  const [runFromStart, setRunFromStart] = useState(
    () =>
      !isReview &&
      !isCompleted &&
      (initialSession?.currentSegmentOrder ?? 0) === 0
  )
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>(() =>
    readDictationAnswerDrafts(video.id, ownerKey)
  )
  const answerDraftsRef = useRef(answerDrafts)
  const [activeView, setActiveView] = useState<'practice' | 'transcript'>(
    'practice'
  )
  const [activePlaybackIndex, setActivePlaybackIndex] = useState<number | null>(
    null
  )
  // Segments the learner retried after an earlier pass: translation stays
  // hidden for these until they pass the segment again.
  const [retriedSegmentIds, setRetriedSegmentIds] = useState<Set<string>>(
    () => new Set()
  )
  const [correctSegmentIds, setCorrectSegmentIds] = useState<Set<string>>(
    () => new Set()
  )
  const [locallyResetSegmentIds, setLocallyResetSegmentIds] = useState<
    Set<string>
  >(() => new Set())
  // The learner's own per-segment progress (status pill in the transcript).
  // Starts from the server overlay, moves optimistically on each attempt, and
  // settles to the server's numbers once a segment has nothing in flight.
  const [segmentProgress, setSegmentProgress] = useState(() =>
    toProgressMap(segments)
  )
  const confirmedProgressRef = useRef(segmentProgress)
  const pendingAttemptsRef = useRef<Record<string, number>>({})
  const replayCountRef = useRef<Record<string, number>>({})
  const segmentStartedAtRef = useRef(0)
  const autoPlayedSegmentIdRef = useRef<string | null>(null)
  const answerTextareaRef = useRef<HTMLTextAreaElement>(null)
  // Every session write chains on this, so writes queued before the session
  // exists still reach the outbox in the order they were made.
  const writeChainRef = useRef<Promise<unknown>>(Promise.resolve())
  // Settles once this run's queued completion write does. It is set as soon as
  // the completion is queued, so Repeat starts a fresh session even while the
  // completion PATCH has not round-tripped yet.
  const completionRef = useRef<Promise<void> | null>(null)
  // Sessions the learner moved away from: late write results for them must
  // not be adopted as the current session again.
  const retiredSessionIdsRef = useRef(new Set<string>())
  // Set once the learner acts. Until then a freshly started session may move
  // the cursor to where the server says; after, the local cursor wins.
  // Review mode starts on its sentence: the session start must not move it.
  const localCursorTouchedRef = useRef(isReview)
  const currentAnswerRef = useRef('')
  const isMountedRef = useRef(false)
  const [currentIndex, setCurrentIndex] = useState(() =>
    isReview
      ? reviewIndex
      : clampIndex(initialSession?.currentSegmentOrder ?? 0, segments.length)
  )
  const [playerController, setPlayerController] = useState<PlayerController>({
    canReplay: false,
    getCurrentTimeMs: () => null,
    message: 'YouTube player is loading.',
    pause: () => undefined,
    playFromMs: () => undefined,
    playSegment: () => undefined,
    replay: () => undefined,
    seekToMs: () => undefined,
    status: 'idle',
  })
  // Latest controller in a ref so effects can call it (pause/playSegment) without
  // re-firing every time the controller object changes (status flips a lot).
  const playerControllerRef = useRef(playerController)
  const handleControllerChange = useCallback((controller: PlayerController) => {
    playerControllerRef.current = controller
    setPlayerController(controller)
  }, [])
  // Full Transcript: loop the caption being viewed, and auto-scroll to follow it.
  const [isRepeatingCaption, setIsRepeatingCaption] = useState(false)
  const [autoScrollTranscript, setAutoScrollTranscript] = useState(true)
  const { preferences, setPreferences } = useDictationPreferences(
    getInitialPreferences(initialSession)
  )
  const currentSegment = segments[currentIndex] ?? null
  const hasCurrentAnswerDraft = currentSegment
    ? Object.prototype.hasOwnProperty.call(answerDrafts, currentSegment.id)
    : false
  const currentAnswerDraft =
    currentSegment && hasCurrentAnswerDraft
      ? (answerDrafts[currentSegment.id] ?? '')
      : ''
  const currentSegmentWasLocallyReset = Boolean(
    currentSegment && locallyResetSegmentIds.has(currentSegment.id)
  )
  // Translation unlocks once the learner types it correctly, or skips it -
  // skipping already reveals the answer, so gating the translation too would
  // just be a second wall. Revealing still keeps the translation gated. A
  // retried segment re-locks the translation (even if it was passed before)
  // until it's passed again.
  const passedAttempt = Boolean(currentAttempt?.isPassed)
  const skippedAttempt = currentAttempt?.action === 'skip'
  const passedCurrentSegment =
    currentSegment !== null &&
    ((currentSegment.attemptStatus === 'correct' &&
      !currentSegmentWasLocallyReset) ||
      correctSegmentIds.has(currentSegment.id)) &&
    !retriedSegmentIds.has(currentSegment.id)
  const currentAnswer =
    currentSegment && !hasCurrentAnswerDraft && passedCurrentSegment
      ? currentSegment.text
      : currentAnswerDraft
  const currentAnswerMatchesSegment = Boolean(
    currentSegment && currentAnswer === currentSegment.text
  )
  const translationSegmentId =
    passedAttempt || skippedAttempt
      ? currentAttempt?.segmentId
      : passedCurrentSegment
        ? currentSegment?.id
        : null
  const isTranslationUnlocked = Boolean(
    ((passedAttempt || skippedAttempt) && currentAttempt?.segmentId) ||
    (passedCurrentSegment && currentSegment?.id)
  )
  const selectedTrack = translationTracks[selectedLanguage] ?? null
  const translationSegment = translationSegmentId
    ? (segments.find(segment => segment.id === translationSegmentId) ?? null)
    : null
  const translationText =
    isTranslationUnlocked && selectedTrack && translationSegment
      ? resolveTrackTranslation(selectedTrack, translationSegment)
      : ''
  // Bilingual full-transcript view: every sentence's caption in the selected
  // language, matched by time overlap. Shown regardless of the effort gate since
  // the full transcript already reveals everything.
  const transcriptTranslations = useMemo(() => {
    const map: Record<string, string> = {}

    if (!selectedTrack) return map

    for (const segment of segments)
      map[segment.id] = resolveTrackTranslation(selectedTrack, segment)

    return map
  }, [selectedTrack, segments])
  // The transcript's status pills read the live progress, not the props.
  const transcriptSegments = useMemo(
    () =>
      segments.map(segment => ({
        ...segment,
        ...(segmentProgress[segment.id] ?? {}),
      })),
    [segmentProgress, segments]
  )

  // runAttempt reads the answer through a ref, so it (and the Check handler
  // built on it) stays stable while the learner types.
  useEffect(() => {
    currentAnswerRef.current = currentAnswer
  }, [currentAnswer])
  // Review mode is one sentence: no moving to the others.
  const canGoPrevious = !isReview && currentIndex > 0
  const canGoNext = !isReview && currentIndex < segments.length - 1
  const shouldContinuePlayback =
    playerController.status === 'playing' ||
    playerController.status === 'buffering'
  // The segment counter and transcript highlight track a single "active caption"
  // so they stay in sync with the video. On the transcript tab the learner
  // scrubs playback freely, so the active caption follows the playhead (updated
  // while playing) and any manual seek. On the practice tab it follows the
  // dictation cursor, since navigating there swaps the segment being typed.
  const activeCaptionIndex =
    activeView === 'transcript'
      ? (activePlaybackIndex ?? currentIndex)
      : currentIndex
  const activeCaptionSegment = segments[activeCaptionIndex] ?? null
  const lockedToReview = isReview && activeView === 'practice'
  const canGoToPreviousCaption = !lockedToReview && activeCaptionIndex > 0
  const canGoToNextCaption =
    !lockedToReview && activeCaptionIndex < segments.length - 1

  const replayCurrentSegment = useCallback(() => {
    if (!currentSegment) return

    replayCountRef.current[currentSegment.id] =
      (replayCountRef.current[currentSegment.id] ?? 0) + 1
    playerController.replay()
  }, [currentSegment, playerController])

  useEffect(() => {
    segmentStartedAtRef.current = Date.now()
  }, [currentSegment?.id])

  useEffect(() => {
    // Auto-replay is a practice-mode behavior: it seeks to the current segment
    // and stops at its end. On the transcript tab we watch continuously, so
    // skip it there to avoid pausing at each caption boundary.
    if (activeView !== 'practice') return
    if (!hasStarted) return
    if (!currentSegment || !playerController.canReplay) return
    if (autoPlayedSegmentIdRef.current === currentSegment.id) return

    const segmentId = currentSegment.id
    const timeoutId = window.setTimeout(() => {
      // Mark AFTER firing: navigating while the video plays pauses it (a side
      // effect of the timing change), which re-creates the controller and re-runs
      // this effect. If we marked up front, that re-run would bail on the guard
      // above and the seek/replay would never happen.
      autoPlayedSegmentIdRef.current = segmentId
      playerController.replay()
    }, 160)

    return () => window.clearTimeout(timeoutId)
  }, [activeView, currentSegment, hasStarted, playerController])

  useEffect(() => {
    if (playerController.status !== 'playing') return

    const intervalId = window.setInterval(() => {
      const timeMs = playerController.getCurrentTimeMs()

      if (timeMs === null) return

      const index = segments.findIndex(
        segment =>
          segment.startMs !== null &&
          segment.endMs !== null &&
          timeMs >= segment.startMs &&
          timeMs < segment.endMs
      )

      if (index >= 0)
        setActivePlaybackIndex(previous =>
          previous === index ? previous : index
        )
    }, 250)

    return () => window.clearInterval(intervalId)
  }, [playerController, segments])

  // Drafts are saved on a short debounce instead of on every keystroke, and
  // flushed when the tab hides or the page goes away so nothing typed is lost.
  const draftWriteTimerRef = useRef<number | null>(null)
  const flushAnswerDrafts = useCallback(() => {
    if (draftWriteTimerRef.current !== null) {
      window.clearTimeout(draftWriteTimerRef.current)
      draftWriteTimerRef.current = null
    }

    writeDictationAnswerDrafts(video.id, answerDraftsRef.current, ownerKey)
  }, [ownerKey, video.id])

  useEffect(() => {
    if (draftWriteTimerRef.current !== null)
      window.clearTimeout(draftWriteTimerRef.current)

    draftWriteTimerRef.current = window.setTimeout(
      flushAnswerDrafts,
      DRAFT_WRITE_DEBOUNCE_MS
    )
  }, [answerDrafts, flushAnswerDrafts])

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') flushAnswerDrafts()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', flushAnswerDrafts)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', flushAnswerDrafts)
      flushAnswerDrafts()
    }
  }, [flushAnswerDrafts])

  const updateAnswerDrafts = useCallback(
    (
      updater:
        | Record<string, string>
        | ((currentDrafts: Record<string, string>) => Record<string, string>)
    ) => {
      const nextDrafts =
        typeof updater === 'function'
          ? updater(answerDraftsRef.current)
          : updater

      answerDraftsRef.current = nextDrafts
      setAnswerDrafts(nextDrafts)
    },
    []
  )

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  // A delivered write's session becomes its run's session. Only the current
  // run's session is the one on screen.
  const adoptSession = useCallback(
    (run: PracticeRun, nextSession: DictationSessionApiRecord) => {
      if (retiredSessionIdsRef.current.has(nextSession.id)) return

      run.session = nextSession

      if (run === runRef.current && isMountedRef.current)
        setSession(nextSession)
    },
    []
  )

  // Drop a run's session so its next write starts or resumes one.
  const retireSession = useCallback((run: PracticeRun) => {
    if (run.session) retiredSessionIdsRef.current.add(run.session.id)

    run.session = null
    run.request = null

    if (run === runRef.current) setSession(null)
  }, [])

  // Start or resume the session, retrying with backoff while the network is
  // down (the request stays pending, so queued writes wait instead of failing).
  // A refusal is final and rejects.
  const requestSession = useCallback(
    async (run: PracticeRun) => {
      await run.gate

      for (let failures = 1; ; failures += 1)
        try {
          const response = await startOrResumeDictationSessionApi({
            videoId: video.id,
          })

          if (isMountedRef.current) setIsSessionStartRetrying(false)

          return response
        } catch (error) {
          if (!isMountedRef.current || !isRetryableSessionStartError(error)) {
            if (isMountedRef.current) setIsSessionStartRetrying(false)

            throw error
          }

          if (run === runRef.current) setIsSessionStartRetrying(true)

          await new Promise(resolve =>
            window.setTimeout(resolve, getSessionStartRetryDelayMs(failures))
          )
        }
    },
    [video.id]
  )

  const ensurePracticeSession = useCallback(
    async (run: PracticeRun) => {
      if (run.session) return run.session
      if (segments.length === 0) return null

      if (!run.request) {
        if (run === runRef.current) setSessionError(null)

        const request: Promise<DictationSessionApiRecord> = requestSession(run)
          .then(response => {
            // The session was retired while this request was in flight.
            if (run.request !== request) return response.session

            run.session = response.session

            // A repeat run replaced this one while the request was in flight:
            // the old run's writes use it, the screen does not.
            if (run !== runRef.current) return response.session

            retiredSessionIdsRef.current.delete(response.session.id)

            if (isMountedRef.current) {
              setSession(response.session)
              setSessionMode(response.mode ?? 'start')

              if (!localCursorTouchedRef.current)
                setCurrentIndex(
                  clampIndex(
                    response.session.currentSegmentOrder,
                    segments.length
                  )
                )
            }

            return response.session
          })
          .catch(error => {
            if (run.request === request) {
              run.request = null

              if (run === runRef.current && isMountedRef.current)
                setSessionError(toErrorMessage(error, text.sessionStartError))
            }

            throw error
          })

        run.request = request
      }

      return run.request
    },
    [requestSession, segments.length, text.sessionStartError]
  )

  useEffect(() => {
    if (session || segments.length === 0) return

    void ensurePracticeSession(runRef.current).catch(() => undefined)
  }, [ensurePracticeSession, segments.length, session])

  const recordFailedWrite = useCallback(
    (writeId: string, failure: FailedSessionWrite, message: string) => {
      failedWritesRef.current.set(writeId, failure)

      if (!isMountedRef.current) return

      setFailedWriteCount(failedWritesRef.current.size)
      setSessionError(message)
    },
    []
  )

  const clearFailedWrite = useCallback((writeId: string) => {
    if (!failedWritesRef.current.delete(writeId)) return
    if (!isMountedRef.current) return

    setFailedWriteCount(failedWritesRef.current.size)

    if (failedWritesRef.current.size === 0) setSessionError(null)
  }, [])

  /**
   * Queue one session write through the shared outbox. Grading never waits
   * for this: the write chains on the session promise of the run it was made
   * in (so a write made before the session exists still lands, in order) and
   * the outbox delivers it in the session's lane with retries. A refusal is
   * kept for a manual retry.
   */
  const queueSessionWrite = useCallback(
    ({
      adopt = true,
      build,
      kind,
      onSettled,
    }: {
      /** False for a write to another session (review mode's attempts). */
      adopt?: boolean
      build: (activeSession: DictationSessionApiRecord) => OutboxEnqueueInput
      kind: SessionWriteKind
      onSettled?: (result: { data: unknown; ok: boolean }) => void
    }) => {
      const writeId = createIdempotencyKey()
      const run = runRef.current

      const send = () => {
        const ready = writeChainRef.current
          .catch(() => undefined)
          .then(() => ensurePracticeSession(run))

        writeChainRef.current = ready

        void ready.then(
          activeSession => {
            if (!activeSession) return

            return outbox.enqueue(build(activeSession)).then(result => {
              if (result.ok) {
                clearFailedWrite(writeId)

                const nextSession = readSessionFromWriteResult(result.data)

                if (nextSession && adopt) adoptSession(run, nextSession)
                onSettled?.({ data: result.data, ok: true })
                return
              }

              // A cursor move only SETS where the learner is, and a 409 means
              // the server will never take this one (the segment is not in
              // the session's transcript, or the write names another
              // learner). Re-sending cannot help and the next move sets it
              // anyway, so it is dropped instead of asking for a retry.
              if (kind === 'cursor' && result.status === 409) {
                clearFailedWrite(writeId)
                onSettled?.({ data: null, ok: false })
                return
              }

              // Status 0 is a client-side failure (network down, queue
              // handed over): its text is not learner copy, so say it here.
              recordFailedWrite(
                writeId,
                { kind, retry: send, run, status: result.status },
                result.status === 0 ? text.saveError : result.error
              )
              onSettled?.({ data: null, ok: false })
            })
          },
          error => {
            recordFailedWrite(
              writeId,
              { kind, retry: send, run, status: 0 },
              toErrorMessage(error, text.sessionStartError)
            )
            onSettled?.({ data: null, ok: false })
          }
        )
      }

      send()
    },
    [
      adoptSession,
      clearFailedWrite,
      ensurePracticeSession,
      outbox,
      recordFailedWrite,
      text.saveError,
      text.sessionStartError,
    ]
  )

  // Review mode never writes the learner's saved position.
  const syncCursor = useCallback(
    (segment: { id: string; order: number }) => {
      if (isReview) return

      queueSessionWrite({
        build: activeSession => buildCursorWrite(activeSession.id, segment),
        kind: 'cursor',
      })
    },
    [isReview, queueSessionWrite]
  )

  const syncSessionPreferences = useCallback(
    (nextPreferences: DictationPracticePreferences) =>
      queueSessionWrite({
        build: activeSession =>
          buildPreferencesWrite(activeSession.id, nextPreferences),
        kind: 'preferences',
      }),
    [queueSessionWrite]
  )

  const goToIndex = useCallback(
    (nextIndex: number) => {
      const safeIndex = clampIndex(nextIndex, segments.length)
      const segment = segments[safeIndex]

      if (!segment) return

      localCursorTouchedRef.current = true
      setCurrentIndex(safeIndex)
      setDraftNotice(null)
      setVocabLookupError(null)
      setShowAnswerWords(false)
      setCurrentAttempt(null)
      setCharCorrection(null)
      syncCursor(segment)
    },
    [segments, syncCursor]
  )

  const goNext = useCallback(() => {
    if (canGoNext) goToIndex(currentIndex + 1)
  }, [canGoNext, currentIndex, goToIndex])

  const goPrevious = useCallback(() => {
    if (canGoPrevious) goToIndex(currentIndex - 1)
  }, [canGoPrevious, currentIndex, goToIndex])

  // Transcript-tab navigation: seek the video to a caption and mark it active,
  // without touching the dictation cursor (which would swap the replay window
  // and pause the video). Playback continues or stays paused exactly as it was.
  const goToCaption = useCallback(
    (nextIndex: number) => {
      const safeIndex = clampIndex(nextIndex, segments.length)
      const segment = segments[safeIndex]

      if (!segment) return

      setActivePlaybackIndex(safeIndex)

      if (segment.startMs !== null)
        playerController.seekToMs(segment.startMs, {
          play: shouldContinuePlayback,
        })
    },
    [playerController, segments, shouldContinuePlayback]
  )

  // This run's progress for the audio cheer: the sentences behind the cursor
  // (the same measure as the progress strip, so a replayed lesson starts
  // over). The rail click picks a sentence; it moves whatever the active tab
  // moves: the typed sentence, or the caption being watched.
  const runDoneCount = isReview
    ? 0
    : isCompleted
      ? segments.length
      : currentIndex

  const handleRailSeek = useCallback(
    (index: number) => {
      if (activeView === 'transcript') goToCaption(index)
      // The sentence already being typed: hear it again (and count the
      // replay) instead of resetting it.
      else if (index === currentIndex) replayCurrentSegment()
      else goToIndex(index)
    },
    [activeView, currentIndex, goToCaption, goToIndex, replayCurrentSegment]
  )

  const handleControlsGoPrevious = useCallback(() => {
    if (activeView === 'transcript') goToCaption(activeCaptionIndex - 1)
    else goPrevious()
  }, [activeCaptionIndex, activeView, goToCaption, goPrevious])

  const handleControlsGoNext = useCallback(() => {
    if (activeView === 'transcript') goToCaption(activeCaptionIndex + 1)
    else goNext()
  }, [activeCaptionIndex, activeView, goNext, goToCaption])

  const toggleRepeatCaption = useCallback(
    () => setIsRepeatingCaption(previous => !previous),
    []
  )

  // Loop the caption the learner is viewing while Repeat is on, and follow it if
  // they select another. The controller is read from a ref so this only re-fires
  // when the caption or the toggle changes - not on every player status flip.
  const activeCaptionStartMs = activeCaptionSegment?.startMs ?? null
  const activeCaptionEndMs = activeCaptionSegment?.endMs ?? null
  useEffect(() => {
    if (activeView !== 'transcript' || !isRepeatingCaption) return
    if (activeCaptionStartMs === null || activeCaptionEndMs === null) return

    playerControllerRef.current.playSegment(
      activeCaptionStartMs,
      activeCaptionEndMs,
      { loop: true }
    )

    return () => playerControllerRef.current.pause()
  }, [activeCaptionEndMs, activeCaptionStartMs, activeView, isRepeatingCaption])

  // Session-scoped preferences apply locally at once and sync the whole
  // desired state, so a merged-away PATCH never loses a field.
  const updateSessionPreferences = useCallback(
    (patch: Partial<DictationPracticePreferences>) =>
      syncSessionPreferences(
        setPreferences(currentPreferences => ({
          ...currentPreferences,
          ...patch,
        }))
      ),
    [setPreferences, syncSessionPreferences]
  )

  const toggleVideo = useCallback(
    () =>
      updateSessionPreferences({ isVideoHidden: !preferences.isVideoHidden }),
    [preferences.isVideoHidden, updateSessionPreferences]
  )

  const changeSpeed = useCallback(
    (playbackSpeed: number) => updateSessionPreferences({ playbackSpeed }),
    [updateSessionPreferences]
  )

  const changeTranslationLanguage = useCallback(
    (language: string) => {
      selectedLanguageRef.current = language
      setSelectedLanguage(language)
      setTranslationError(null)

      // '' is "None": nothing to fetch.
      if (!language || translationTracks[language]) return
      if (translationRequestsRef.current.has(language)) return

      translationRequestsRef.current.add(language)
      getDictationTranslationTrackApi({ language, videoId: video.id })
        .then(track => {
          if (isMountedRef.current)
            setTranslationTracks(currentTracks => ({
              ...currentTracks,
              [language]: track,
            }))
        })
        .catch(error => {
          // A language the learner already moved away from fails quietly;
          // picking it again refetches.
          if (isMountedRef.current && selectedLanguageRef.current === language)
            setTranslationError(toErrorMessage(error, text.translationError))
        })
        .finally(() => translationRequestsRef.current.delete(language))
    },
    [text.translationError, translationTracks, video.id]
  )

  // Settle a segment's progress once it has no attempt in flight: the server's
  // numbers on success, or the last confirmed ones if the write was refused.
  const settleSegmentProgress = useCallback(
    (segmentId: string, serverProgress: SegmentProgress | null) => {
      const pending = Math.max(
        0,
        (pendingAttemptsRef.current[segmentId] ?? 1) - 1
      )

      pendingAttemptsRef.current[segmentId] = pending

      if (serverProgress)
        confirmedProgressRef.current = {
          ...confirmedProgressRef.current,
          [segmentId]: serverProgress,
        }

      if (pending > 0 || !isMountedRef.current) return

      const settled = confirmedProgressRef.current[segmentId]

      if (settled)
        setSegmentProgress(currentProgress => ({
          ...currentProgress,
          [segmentId]: settled,
        }))
    },
    []
  )

  const runAttempt = useCallback(
    (action: DictationAttemptAction) => {
      if (!currentSegment) return

      // Grade first, synchronously: the verdict never waits on the session
      // start or the network. The write is queued behind them instead.
      const activeSession = runRef.current.session
      const idempotencyKey = createIdempotencyKey()
      const replayCountDelta = replayCountRef.current[currentSegment.id] ?? 0
      const timeSpentMs = Math.max(0, Date.now() - segmentStartedAtRef.current)
      const typedAnswer =
        answerDraftsRef.current[currentSegment.id] ??
        answerTextareaRef.current?.value ??
        currentAnswerRef.current
      // Check also auto-corrects: rewrite the words the learner got right to the
      // canonical case/punctuation/spacing, while genuinely wrong words are kept
      // for them to fix. The char display then renders THIS corrected draft.
      const displayAnswer =
        action === 'check'
          ? autoCorrectAnswer(currentSegment.text, typedAnswer)
          : typedAnswer
      // Word-level result feeds analytics/persistence and scores the ORIGINAL
      // typing; the char-level result drives the guided display of the corrected
      // draft. Same expected text, two representations (F1).
      const correction = buildDictationCorrection({
        action,
        expectedText: currentSegment.text,
        typedAnswer,
      })
      const charResult = buildCharCorrection({
        action,
        expectedText: currentSegment.text,
        typedAnswer: displayAnswer,
      })
      const localAttempt = createLocalDictationAttempt({
        correction,
        expectedText: currentSegment.text,
        idempotencyKey,
        userId: activeSession?.userId ?? ownerKey,
        replayCountDelta,
        segmentId: currentSegment.id,
        sessionId: activeSession?.id ?? '',
        timeSpentMs,
        transcriptId: currentSegment.transcriptId,
        typedAnswer,
        videoId: currentSegment.videoId,
      })
      const segmentId = currentSegment.id

      localCursorTouchedRef.current = true

      // Score on the client for instant feedback; the server recomputes the
      // identical correction when it persists the attempt in the background.
      setDraftNotice(null)
      setVocabLookupError(null)
      setShowAnswerWords(false)

      // Resolved (correct / reveal / skip): fill the full canonical answer into
      // the textarea like DailyDictation, and keep it so revisiting the segment
      // shows the answer again. A wrong Check swaps in the auto-corrected draft:
      // matched words become canonical, the boundary word is underlined in place,
      // and the caret drops just after it so nothing typed past it is lost.
      if (correction.isPassed || action === 'reveal' || action === 'skip')
        updateAnswerDrafts(currentDrafts => ({
          ...currentDrafts,
          [segmentId]: currentSegment.text,
        }))
      else if (action === 'check')
        updateAnswerDrafts(currentDrafts => ({
          ...currentDrafts,
          [segmentId]: displayAnswer,
        }))

      replayCountRef.current[segmentId] = 0
      segmentStartedAtRef.current = Date.now()

      // A fresh pass re-unlocks the translation for a previously retried segment.
      if (correction.isPassed) {
        setCorrectSegmentIds(currentIds => {
          if (currentIds.has(segmentId)) return currentIds

          const nextIds = new Set(currentIds)

          nextIds.add(segmentId)

          return nextIds
        })
        setLocallyResetSegmentIds(currentIds => {
          if (!currentIds.has(segmentId)) return currentIds

          const nextIds = new Set(currentIds)

          nextIds.delete(segmentId)

          return nextIds
        })
        setRetriedSegmentIds(currentIds => {
          if (!currentIds.has(segmentId)) return currentIds

          const nextIds = new Set(currentIds)

          nextIds.delete(segmentId)

          return nextIds
        })
      }

      // Feedback is shown in place; the learner advances with Next / Enter.
      setCurrentAttempt(localAttempt)
      setCharCorrection(charResult)
      pendingAttemptsRef.current[segmentId] =
        (pendingAttemptsRef.current[segmentId] ?? 0) + 1
      setSegmentProgress(currentProgress => ({
        ...currentProgress,
        [segmentId]: applyAttemptToProgress(
          currentProgress[segmentId],
          localAttempt
        ),
      }))

      queueSessionWrite({
        // Review attempts go to the session that recorded the sentence and
        // leave its position alone (the route reads `review`).
        adopt: !review,
        build: queuedSession =>
          buildAttemptWrite(review ? review.sessionId : queuedSession.id, {
            action,
            idempotencyKey,
            replayCountDelta,
            ...(review ? { review: true } : {}),
            segmentId,
            timeSpentMs,
            typedAnswer,
          }),
        kind: 'attempt',
        onSettled: ({ data, ok }) => {
          const { attempt, progress } = readAttemptWriteResult(data)

          settleSegmentProgress(segmentId, ok ? progress : null)

          // The server's record wins (real id for vocab lookups, its verdict
          // if it ever disagreed), as long as this is still the shown attempt.
          if (attempt && isMountedRef.current)
            setCurrentAttempt(shownAttempt =>
              shownAttempt?.idempotencyKey === idempotencyKey
                ? attempt
                : shownAttempt
            )
        },
      })
    },
    [
      currentSegment,
      ownerKey,
      queueSessionWrite,
      review,
      settleSegmentProgress,
      updateAnswerDrafts,
    ]
  )

  // A resolved attempt (passed, revealed, or skipped) shows the answer and waits
  // for the learner to advance with Next / Enter.
  const persistedCorrectDraft = Boolean(
    !currentAttempt && passedCurrentSegment && currentAnswerMatchesSegment
  )
  const attemptResolved = currentAttempt
    ? currentAttempt.isPassed ||
      currentAttempt.action === 'reveal' ||
      currentAttempt.action === 'skip'
    : persistedCorrectDraft
  const isRevealedAttempt = Boolean(
    currentAttempt &&
    (currentAttempt.action === 'reveal' || currentAttempt.action === 'skip')
  )
  const guidedStatus: GuidedStatus = isRevealedAttempt
    ? 'revealed'
    : currentAnswerMatchesSegment
      ? 'correct'
      : currentAttempt
        ? currentAttempt.isPassed
          ? 'correct'
          : currentAttempt.action === 'reveal' ||
              currentAttempt.action === 'skip'
            ? 'revealed'
            : 'incorrect'
        : 'idle'
  // Retry stays available for any segment the learner has checked at least once -
  // whether from this attempt or a persisted one from an earlier visit.
  const hasCheckedCurrent =
    Boolean(currentAttempt) ||
    (!currentSegmentWasLocallyReset && (currentSegment?.attemptCount ?? 0) > 0)

  const advanceAfterAttempt = useCallback(() => {
    // Review mode: the one sentence is done, show where to go next. Nothing
    // is completed on the session.
    if (isReview) {
      setReviewEnd({ passed: Boolean(currentAttempt?.isPassed) })
      setVocabLookupError(null)
      setShowAnswerWords(false)
      return
    }

    // Keep the resolved answer in the draft so revisiting the segment shows it.
    if (canGoNext) {
      goToIndex(currentIndex + 1)
      return
    }

    setVocabLookupError(null)
    setShowAnswerWords(false)
    setCurrentAttempt(null)
    setCharCorrection(null)
    setIsCompleted(true)

    // Finishing the last segment completes the video. Mark the session completed
    // explicitly (queued in the same lane after any pending attempt) so the
    // completion is recorded no matter how the last segment resolved -
    // including reveal, which the server's pass/skip cursor-advance path would
    // otherwise miss. Idempotent: re-marking a completed session stays a single
    // completed session.
    completionRef.current = new Promise<void>(resolve =>
      queueSessionWrite({
        build: activeSession => buildCompletionWrite(activeSession.id),
        kind: 'completion',
        onSettled: () => resolve(),
      })
    )
  }, [
    canGoNext,
    currentAttempt,
    currentIndex,
    goToIndex,
    isReview,
    queueSessionWrite,
  ])

  const retryCurrent = useCallback(() => {
    if (currentSegment) {
      updateAnswerDrafts(currentDrafts => ({
        ...currentDrafts,
        [currentSegment.id]: '',
      }))
      setRetriedSegmentIds(currentIds => {
        const nextIds = new Set(currentIds)

        nextIds.add(currentSegment.id)

        return nextIds
      })
      setCorrectSegmentIds(currentIds => {
        if (!currentIds.has(currentSegment.id)) return currentIds

        const nextIds = new Set(currentIds)

        nextIds.delete(currentSegment.id)

        return nextIds
      })
    }

    setCurrentAttempt(null)
    setCharCorrection(null)
    setVocabLookupError(null)
    setShowAnswerWords(false)
    replayCurrentSegment()
  }, [currentSegment, replayCurrentSegment, updateAnswerDrafts])

  // Repeat and Rewind move the learner on: a Results open still waiting on the
  // save no longer navigates, and a finished run hands over to a new one. A
  // finished session takes no more attempts, cursor moves or completions, so
  // the new run starts a fresh session once the old run's completion lands.
  // The local completion flag counts too: the completion PATCH may still be
  // queued, so the session can read 'active' here for a moment yet.
  const beginNextRun = useCallback(() => {
    resultsRequestIdRef.current += 1
    setIsSavingResults(false)

    const run = runRef.current
    const completion = completionRef.current

    if (!completion && (!run.session || run.session.status === 'active')) return

    setRunWasFinishedBefore(true)

    // The old run keeps its session, so its queued writes still land there.
    if (run.session) retiredSessionIdsRef.current.add(run.session.id)

    completionRef.current = null
    runRef.current = {
      gate: completion ?? Promise.resolve(),
      request: null,
      session: null,
    }
    setSession(null)
  }, [])

  // Rewind: just navigate back to the first segment, keep drafts and stats.
  const goToFirstSegment = useCallback(() => {
    beginNextRun()
    setIsCompleted(false)
    setCompletedOnLoad(false)
    setRunFromStart(true)
    setVocabLookupError(null)
    setShowAnswerWords(false)
    setCurrentAttempt(null)
    setCharCorrection(null)
    goToIndex(0)
  }, [beginNextRun, goToIndex])

  // Restart: clear this session's local progress and replay from segment one.
  // Saved attempts, completions, badges, and server cursor stay untouched.
  const restartProgress = useCallback(() => {
    const firstSegment = segments[0]

    beginNextRun()
    localCursorTouchedRef.current = true
    updateAnswerDrafts({})
    setCurrentIndex(0)
    setActivePlaybackIndex(0)
    setActiveView('practice')
    setDraftNotice(null)
    setVocabLookupError(null)
    setShowAnswerWords(false)
    setCurrentAttempt(null)
    setCharCorrection(null)
    setIsCompleted(false)
    setCompletedOnLoad(false)
    setRunFromStart(true)
    setHasStarted(true)
    setCorrectSegmentIds(new Set())
    setLocallyResetSegmentIds(new Set(segments.map(segment => segment.id)))
    setRetriedSegmentIds(new Set())
    autoPlayedSegmentIdRef.current = null

    if (firstSegment?.startMs !== null && firstSegment?.endMs !== null)
      playerControllerRef.current.playSegment(
        firstSegment.startMs,
        firstSegment.endMs
      )
  }, [beginNextRun, segments, updateAnswerDrafts])

  // Retry everything the server refused. A session-level refusal (gone or no
  // longer usable) re-resolves the session first; cursor and preference
  // writes are not replayed as they were but re-sent from the current state.
  const retryFailedWrites = useCallback(() => {
    const failures = [...failedWritesRef.current.values()]

    failedWritesRef.current.clear()
    setFailedWriteCount(0)
    setSessionError(null)

    for (const failure of failures)
      if (failure.status === 404 || failure.status === 409)
        retireSession(failure.run)

    for (const failure of failures)
      if (failure.kind === 'attempt' || failure.kind === 'completion')
        failure.retry()

    if (failures.some(failure => failure.kind === 'preferences'))
      syncSessionPreferences(preferences)

    const cursorSegment = segments[currentIndex]

    if (cursorSegment) syncCursor(cursorSegment)
  }, [
    currentIndex,
    preferences,
    retireSession,
    segments,
    syncCursor,
    syncSessionPreferences,
  ])

  // Results reads what the server has, so wait for this page's queued writes
  // to land first (bounded, so a dead connection cannot strand the learner).
  const resultsHref = `/dictation/videos/${video.id}/results`
  const practiceHref = `/dictation/videos/${video.id}/practice`
  const openResults = useCallback(async () => {
    const requestId = resultsRequestIdRef.current + 1

    resultsRequestIdRef.current = requestId
    setIsSavingResults(true)

    const deadline = Date.now() + RESULTS_SAVE_TIMEOUT_MS
    let timeoutId: number | undefined

    // The write chain only waits on the session start; the outbox wait after
    // it shares the same deadline. Either running out just means the outbox
    // keeps delivering in the background while Results opens.
    const isChainReady = await Promise.race([
      writeChainRef.current.catch(() => undefined).then(() => true),
      new Promise<false>(resolve => {
        timeoutId = window.setTimeout(
          () => resolve(false),
          RESULTS_SAVE_TIMEOUT_MS
        )
      }),
    ])

    window.clearTimeout(timeoutId)

    if (isChainReady)
      await outbox.whenIdle({
        timeoutMs: Math.max(0, deadline - Date.now()),
      })

    // Unmounted, or Repeat / Rewind moved the learner on during the wait.
    if (!isMountedRef.current || resultsRequestIdRef.current !== requestId)
      return

    setIsSavingResults(false)

    // A refused write stays on screen with its Retry instead of being left
    // behind by the navigation.
    if (failedWritesRef.current.size > 0) return

    router.push(resultsHref)
  }, [outbox, resultsHref, router])

  // Check / Enter: grade the draft, or advance once the answer is resolved.
  const checkDraft = useCallback(() => {
    if (attemptResolved) advanceAfterAttempt()
    else runAttempt('check')
  }, [advanceAfterAttempt, attemptResolved, runAttempt])

  // Skip button: reveal the answer (recorded as a skip) and wait for Next.
  const skipSegment = useCallback(() => {
    if (attemptResolved) advanceAfterAttempt()
    else runAttempt('skip')
  }, [advanceAfterAttempt, attemptResolved, runAttempt])

  const handleEscapeShortcut = useCallback(() => {
    // Retry (clear the draft + replay) ONLY after a live, still-wrong attempt in
    // this session. A persisted attemptCount from an earlier visit - which now
    // survives because resuming no longer wipes progress - must NOT make Esc clear
    // a sentence the learner is freshly typing; there, Esc skips/reveals instead.
    if (currentAttempt && !currentAttempt.isPassed) retryCurrent()
    else skipSegment()
  }, [currentAttempt, retryCurrent, skipSegment])

  // Ctrl+[ / Ctrl+] use the tab-aware handlers so they move the dictation cursor
  // on the practice tab and scrub captions on the Full Transcript tab.
  const shortcutHandlers = useMemo(
    () => ({
      check: checkDraft,
      escape: handleEscapeShortcut,
      next: handleControlsGoNext,
      previous: handleControlsGoPrevious,
      replay: replayCurrentSegment,
    }),
    [
      checkDraft,
      handleEscapeShortcut,
      handleControlsGoNext,
      handleControlsGoPrevious,
      replayCurrentSegment,
    ]
  )

  useDictationShortcuts({
    enabled: preferences.showShortcuts,
    handlers: shortcutHandlers,
  })

  // While actively practicing an unfinished video, intercept in-app link clicks
  // (Next soft navigation) and route them through the styled confirm modal below
  // instead of leaving silently. Hard reload / tab-close is intentionally NOT
  // guarded: browsers only allow their own un-styleable dialog there, and
  // progress is saved + resumable, so a reload just picks up where you left off.
  useEffect(() => {
    if (!hasStarted || isCompleted || reviewEnd) return

    function handleClickCapture(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return

      const anchor = (event.target as HTMLElement | null)?.closest('a')

      if (!anchor || anchor.target === '_blank') return

      const href = anchor.getAttribute('href')

      if (!href || href.startsWith('#')) return

      let target: string

      try {
        const destination = new URL(href, window.location.href)

        // Different origin = external link; let the browser handle it.
        if (destination.origin !== window.location.origin) return

        // Same page (no real navigation) = nothing to guard.
        if (
          destination.pathname === window.location.pathname &&
          destination.search === window.location.search
        )
          return

        target = `${destination.pathname}${destination.search}${destination.hash}`
      } catch {
        // The base could not be resolved (non-standard location). Treat an
        // absolute URL as external and guard a relative / in-app href.
        if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return

        target = href
      }

      event.preventDefault()
      event.stopPropagation()
      setPendingLeaveHref(target)
    }

    document.addEventListener('click', handleClickCapture, true)

    return () => document.removeEventListener('click', handleClickCapture, true)
  }, [hasStarted, isCompleted, reviewEnd])

  // In-progress work to resume: initialSession is loaded only when status is
  // 'active', so a currentSegmentOrder past sentence 1 means the learner has
  // unfinished progress on this attempt (a fully-finished video has no active
  // session). This is the only state that shows the Continue/Restart ready panel;
  // an already-completed video with no in-progress work shows the finish screen
  // instead (see the `isCompleted` initializer above).
  const hasResumableProgress =
    !isReview && (initialSession?.currentSegmentOrder ?? 0) > 0
  const readyActionLabel = hasResumableProgress
    ? text.continueAction
    : text.startAction

  if (!currentSegment)
    return (
      <EmptyState
        action={{ href: '/dictation', label: text.backToLab, tone: 'ink' }}
        body={text.emptyDescription}
        icon={<Headphones />}
        title={text.emptyTitle}
      />
    )

  // `max` stacks the video above the tabs, so the whole body scrolls as one
  // column there. Every other size keeps the two-column split on lg, where the
  // video and the practice/transcript pane each own their scrollbar.
  const isAudio = isAudioLesson(video)
  // An audio lesson's player has the video card's shape, so it takes the
  // same grid and sizes as a YouTube lesson.
  const isVideoStacked = preferences.videoSize === 'max'
  // Before Start, the practice column is one big start panel as tall as the
  // video beside it: the row sizes to the video instead of the viewport.
  const isReadyPanel = activeView === 'practice' && !hasStarted && !isCompleted

  return (
    <div className="mx-auto flex h-full min-h-0 w-full min-w-0 flex-col">
      <Dialog
        open={pendingLeaveHref !== null}
        onOpenChange={open => {
          if (!open) setPendingLeaveHref(null)
        }}
      >
        <DialogContent className="border-line bg-surface rounded-panel border">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl leading-tight font-semibold tracking-normal">
              {text.leaveTitle}
            </DialogTitle>
            <DialogDescription className="text-ink-soft text-base leading-7 font-normal">
              {text.leaveDescription}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="bg-tint border-line border-t">
            <ActionButton
              type="button"
              tone="paper"
              onClick={() => setPendingLeaveHref(null)}
            >
              {text.keepPracticing}
            </ActionButton>
            <ActionButton
              type="button"
              onClick={() => {
                const destination = pendingLeaveHref

                setPendingLeaveHref(null)

                if (destination) router.push(destination)
              }}
            >
              {text.leave}
            </ActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Below sm this frame, the toolbar strip and the video card go flat: on a
          phone they stacked four ink frames inside the page shell. The
          shadow-none needs `!` because the light-up shadow retints in
          globals.css are unlayered and would otherwise put the ledge back. */}
      <section className="border-line bg-surface rounded-panel flex h-full min-h-0 min-w-0 flex-col gap-2 border p-2 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none! sm:p-3">
        {/* Header, toolbar, and footer are fixed chrome: they keep their
            natural height and the video/practice area absorbs the rest. */}
        <div className="shrink-0">
          <DictationPracticeHeader
            completions={completions}
            isResuming={sessionMode === 'resume'}
            level={video.level}
            title={video.title}
            translationLanguages={translationLanguages}
            translationLanguage={selectedLanguage}
            onTranslationLanguageChange={changeTranslationLanguage}
            videoId={video.id}
          />
        </div>

        {/* Tabs wrap the toolbar row AND the panes below it, so the triggers
            can sit at the right end of the toolbar while their panels stay in
            the right-hand column. */}
        <Tabs
          value={activeView}
          onValueChange={value =>
            setActiveView(value as 'practice' | 'transcript')
          }
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
        >
          <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2">
            <DictationControls
              answerTextSize={preferences.answerTextSize}
              canGoNext={canGoToNextCaption}
              canGoPrevious={canGoToPreviousCaption}
              canReplay={playerController.canReplay}
              hasVideo={!isAudio}
              isVideoHidden={preferences.isVideoHidden}
              onAnswerTextSizeChange={answerTextSize =>
                setPreferences(currentPreferences => ({
                  ...currentPreferences,
                  answerTextSize,
                }))
              }
              onGoNext={handleControlsGoNext}
              onGoPrevious={handleControlsGoPrevious}
              // From review mode, Rewind and Restart open the whole video.
              onGoToFirstSegment={
                isReview ? () => router.push(practiceHref) : goToFirstSegment
              }
              onReplay={replayCurrentSegment}
              onRestart={
                isReview ? () => router.push(practiceHref) : restartProgress
              }
              onSpeedChange={changeSpeed}
              onToggleVideo={toggleVideo}
              onVideoSizeChange={videoSize =>
                setPreferences(currentPreferences => ({
                  ...currentPreferences,
                  videoSize,
                }))
              }
              onToggleChange={(key, value) => {
                if (key === 'showShortcuts')
                  updateSessionPreferences({ showShortcuts: value })
                else
                  setPreferences(currentPreferences => ({
                    ...currentPreferences,
                    [key]: value,
                  }))
              }}
              playbackSpeed={preferences.playbackSpeed}
              toggles={{
                showAnswerImmediately: preferences.showAnswerImmediately,
                showFullAnswer: preferences.showFullAnswer,
                showShortcuts: preferences.showShortcuts,
              }}
              videoSize={preferences.videoSize}
            />

            <TabsList
              variant="line"
              aria-label={text.views}
              className="rounded-control ml-auto flex h-auto! w-auto min-w-0 shrink-0 flex-wrap justify-end gap-2 p-0"
            >
              {/* Icon plus label, and below sm the label goes sr-only so the
                  triggers shrink to icons without losing their names. */}
              <TabsTrigger
                value="practice"
                className={PRACTICE_TAB_TRIGGER_CLASS_NAME}
              >
                <Headphones
                  aria-hidden="true"
                  className="size-4"
                />
                <span className="max-sm:sr-only">{text.listenTab}</span>
              </TabsTrigger>
              <TabsTrigger
                value="transcript"
                className={PRACTICE_TAB_TRIGGER_CLASS_NAME}
              >
                <ScrollText
                  aria-hidden="true"
                  className="size-4"
                />
                <span className="max-sm:sr-only">{text.transcriptTab}</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {hasStarted && !isCompleted && !isReview ? (
            <PracticeProgressStrip
              current={currentIndex}
              total={segments.length}
            />
          ) : null}

          <div
            className={cn(
              'grid min-h-0 min-w-0 flex-1 items-start gap-2 overflow-y-auto',
              !isVideoStacked && 'lg:overflow-hidden',
              isReadyPanel && 'content-start',
              VIDEO_GRID_CLASS_NAME[preferences.videoSize]
            )}
          >
            <div
              className={cn(
                'min-w-0 self-start',
                !isVideoStacked &&
                  'lg:h-full lg:min-h-0 lg:self-stretch lg:overflow-y-auto lg:pr-1',
                // A column, so the audio cheer can center in the space left.
                isAudio && 'lg:flex lg:flex-col'
              )}
            >
              <DictationMediaPlayer
                // The rail marks what the active tab is on: the typed
                // sentence, or the caption being watched.
                currentIndex={activeCaptionIndex}
                hidden={preferences.isVideoHidden}
                onControllerChange={handleControllerChange}
                onHiddenChange={hidden =>
                  updateSessionPreferences({ isVideoHidden: hidden })
                }
                // Pausing on the bar ends a caption loop, so the Repeat
                // toggle never claims a loop that is no longer running.
                onPause={() => setIsRepeatingCaption(false)}
                // Review is one sentence and a finished run shows its end
                // screen: the rail shows progress there, but jumps nowhere.
                onSeekSegment={
                  activeView === 'practice' && (isReview || isCompleted)
                    ? undefined
                    : handleRailSeek
                }
                playbackSpeed={preferences.playbackSpeed}
                segments={segments}
                timing={{
                  endMs: currentSegment.endMs,
                  startMs: currentSegment.startMs,
                }}
                className="max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none!"
                video={video}
                videoSize={preferences.videoSize}
              />
              {/* An audio lesson's player is one row: the space a video frame
                  would take holds one centered cheer instead (wide screens
                  only, so on a phone the answer box stays high). */}
              {isAudio && !isReview && !isVideoStacked ? (
                <AudioRunJourney
                  className="py-6 max-lg:hidden lg:my-auto"
                  done={runDoneCount}
                  total={segments.length}
                />
              ) : null}
            </div>

            <div
              className={cn(
                'flex min-w-0 flex-col',
                isReadyPanel
                  ? 'self-stretch'
                  : !isVideoStacked && 'lg:h-full lg:min-h-0'
              )}
            >
              <TabsContent
                value="practice"
                className={cn(
                  'grid min-w-0 content-start gap-2',
                  !isVideoStacked &&
                    'lg:min-h-0 lg:snap-y lg:snap-proximity lg:overflow-y-auto lg:pr-1 lg:*:snap-start',
                  isReadyPanel && 'flex-1 content-stretch'
                )}
              >
                {isCompleted ? (
                  <PracticeFinish
                    correct={runFromStart ? correctSegmentIds.size : null}
                    focusTitle={!completedOnLoad}
                    hasTopic={Boolean(video.topicId)}
                    journeyStep={
                      topicRecord
                        ? topicStepLine(
                            // The page's record predates this visit: a first
                            // finish earlier in it already counts once.
                            runWasFinishedBefore && completions === 0
                              ? {
                                  ...topicRecord,
                                  done: Math.min(
                                    topicRecord.total,
                                    topicRecord.done + 1
                                  ),
                                }
                              : topicRecord,
                            {
                              finished: !completedOnLoad,
                              wasFinishedBefore: runWasFinishedBefore,
                            },
                            text
                          )
                        : null
                    }
                    next={nextVideo}
                    secondary={
                      <>
                        <ActionButton
                          href={resultsHref}
                          aria-busy={isSavingResults || undefined}
                          onClick={event => {
                            // Let new-tab / modified clicks through untouched.
                            if (
                              event.metaKey ||
                              event.ctrlKey ||
                              event.shiftKey ||
                              event.altKey ||
                              event.button !== 0
                            )
                              return

                            event.preventDefault()

                            if (!isSavingResults) void openResults()
                          }}
                          tone="paper"
                        >
                          {isSavingResults ? text.saving : text.viewResults}
                        </ActionButton>
                        <ActionButton
                          type="button"
                          tone="paper"
                          onClick={restartProgress}
                        >
                          {text.repeatExercise}
                        </ActionButton>
                      </>
                    }
                    total={segments.length}
                  />
                ) : review && reviewEnd ? (
                  <ReviewEnd
                    left={review.left + (reviewEnd.passed ? 0 : 1)}
                    nextHref={review.nextHref}
                  />
                ) : !hasStarted ? (
                  // Raw button: the whole panel is the start target, a big
                  // play disc in the middle, not a small pill floating in
                  // empty space.
                  <button
                    aria-describedby="dictation-ready-progress"
                    aria-label={readyActionLabel}
                    className="group border-line rounded-panel focus-visible:ring-brand/40 from-pastel-sky via-pastel-lilac/40 to-surface hover:shadow-card grid min-h-56 w-full place-items-center border bg-linear-160 p-6 text-center transition-shadow outline-none focus-visible:ring-4"
                    onClick={() => setHasStarted(true)}
                    type="button"
                  >
                    <span className="grid justify-items-center gap-4">
                      <span
                        aria-hidden="true"
                        className="bg-cta text-cta-fg shadow-card grid size-20 place-items-center rounded-full transition-transform duration-200 group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none sm:size-24"
                      >
                        <Play className="ml-1 size-9 fill-current sm:size-10" />
                      </span>
                      <span className="grid gap-1">
                        <span className="font-sans text-xl font-medium">
                          {readyActionLabel}
                        </span>
                        <span
                          className="text-ink-soft text-sm font-normal"
                          id="dictation-ready-progress"
                        >
                          {format(text.progressLabel, {
                            current: currentIndex + 1,
                            total: segments.length,
                          })}
                        </span>
                      </span>
                    </span>
                  </button>
                ) : (
                  <>
                    <GuidedAnswerInput
                      answerTextSize={preferences.answerTextSize}
                      correction={charCorrection}
                      expectedText={currentSegment.text}
                      hintWords={
                        currentSegment.hintsOverridden
                          ? currentSegment.hints
                          : undefined
                      }
                      inputRef={answerTextareaRef}
                      onChange={answer => {
                        if (
                          currentAttempt?.isPassed &&
                          answer !== currentSegment.text
                        ) {
                          setCurrentAttempt(null)
                          setCharCorrection(null)
                        }

                        updateAnswerDrafts(currentDrafts => ({
                          ...currentDrafts,
                          [currentSegment.id]: answer,
                        }))
                      }}
                      onCheck={checkDraft}
                      onReveal={handleEscapeShortcut}
                      renderCorrectionWord={({ children, className, term }) => (
                        <QuickVocabWordButton
                          attemptId={currentAttempt?.id ?? null}
                          className={className}
                          contextSentence={currentSegment.text}
                          onError={setVocabLookupError}
                          segmentId={currentSegment.id}
                          term={term}
                          videoId={video.id}
                        >
                          {children}
                        </QuickVocabWordButton>
                      )}
                      revealAnswerWords={showAnswerWords}
                      showAnswerImmediately={preferences.showAnswerImmediately}
                      showFullAnswer={preferences.showFullAnswer}
                      status={guidedStatus}
                      statusAction={
                        <>
                          {attemptResolved ? (
                            <>
                              {guidedStatus === 'correct' &&
                              !showAnswerWords ? (
                                <ActionButton
                                  type="button"
                                  tone="paper"
                                  className="px-4 py-1 text-sm"
                                  onClick={() => setShowAnswerWords(true)}
                                >
                                  {text.showAnswerWords}
                                </ActionButton>
                              ) : null}
                              <ActionButton
                                type="button"
                                onClick={advanceAfterAttempt}
                              >
                                {canGoNext || isReview
                                  ? text.next
                                  : text.finish}
                              </ActionButton>
                            </>
                          ) : (
                            <>
                              <ActionButton
                                type="button"
                                onClick={checkDraft}
                              >
                                {text.check}
                              </ActionButton>
                              <ActionButton
                                type="button"
                                tone="paper"
                                className="px-4 py-1 text-sm"
                                onClick={skipSegment}
                              >
                                {text.skip}
                              </ActionButton>
                            </>
                          )}
                          {hasCheckedCurrent ? (
                            <ActionButton
                              type="button"
                              tone="paper"
                              className="px-4 py-1 text-sm"
                              onClick={retryCurrent}
                            >
                              {text.retry}
                            </ActionButton>
                          ) : null}
                        </>
                      }
                      value={currentAnswer}
                    />

                    {vocabLookupError ? (
                      <InlineNotice tone="error">
                        {vocabLookupError}
                      </InlineNotice>
                    ) : null}

                    {translationLanguages.length > 0 && selectedLanguage ? (
                      <DictationTranslation
                        error={translationError}
                        isLoading={!selectedTrack && !translationError}
                        isUnlocked={isTranslationUnlocked}
                        language={selectedLanguage}
                        text={translationText}
                      />
                    ) : null}
                  </>
                )}
              </TabsContent>

              <TabsContent
                value="transcript"
                className={cn(
                  'grid min-w-0',
                  !isVideoStacked && 'lg:min-h-0 lg:overflow-hidden'
                )}
              >
                <DictationFullTranscript
                  autoScroll={autoScrollTranscript}
                  canRepeat={
                    activeCaptionSegment?.startMs != null &&
                    activeCaptionSegment?.endMs != null
                  }
                  currentSegmentId={currentSegment.id}
                  fillAvailableHeight={!isVideoStacked}
                  isActive={activeView === 'transcript'}
                  isRepeating={isRepeatingCaption}
                  onSelectSegment={segment => {
                    const index = segments.findIndex(
                      item => item.id === segment.id
                    )

                    if (index >= 0) goToCaption(index)
                  }}
                  onToggleAutoScroll={() =>
                    setAutoScrollTranscript(previous => !previous)
                  }
                  onToggleRepeat={toggleRepeatCaption}
                  playingSegmentId={activeCaptionSegment?.id ?? null}
                  segments={transcriptSegments}
                  translations={transcriptTranslations}
                />
              </TabsContent>
            </div>
          </div>
        </Tabs>

        {draftNotice ? (
          <div
            role="status"
            className="border-line bg-tint rounded-control shrink-0 border p-2 text-xs leading-5 font-semibold"
          >
            {draftNotice}
          </div>
        ) : null}

        {/* Status line, shortcut legend, and the legend toggle share one row so
            the frame's bottom edge costs a single line. */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p
            role={sessionError ? 'alert' : undefined}
            className={cn(
              'text-ink-soft min-w-0 flex-1 text-xs leading-5 font-normal',
              sessionError && 'text-danger font-semibold'
            )}
          >
            {sessionError ??
              (isSessionStartRetrying ? text.retryingConnection : null) ??
              (currentSegment.startMs === null || currentSegment.endMs === null
                ? text.untimedSegment
                : null)}
            {sessionError && failedWriteCount > 0 ? (
              <button
                type="button"
                onClick={retryFailedWrites}
                className="soft-press hover-pop text-ink decoration-brand ml-2 inline-flex min-h-11 items-center font-medium underline underline-offset-2"
              >
                {text.retrySaving}
              </button>
            ) : null}
          </p>
          {preferences.showShortcuts ? (
            <div className="text-ink-soft hidden flex-wrap gap-x-3 gap-y-1 text-xs font-normal md:flex">
              <span>{text.shortcutReplay}</span>
              <span>{text.shortcutCheck}</span>
              <span>{text.shortcutMove}</span>
            </div>
          ) : null}
        </footer>
      </section>
    </div>
  )
}
