import type { IeltsPartCheck } from '../attempts/attemptRecords'
import type { IeltsAnswerKey } from './answerKey'
import { type IeltsAnswers, scoreObjective } from './scoreObjective'

/** The questions and choose-N groups of one part. */
export function answerKeyForPart(
  key: IeltsAnswerKey,
  part: number
): IeltsAnswerKey {
  return {
    questions: key.questions.filter(question => question.part === part),
    groups: key.groups.filter(group => group.part === part),
  }
}

/**
 * Practice "check this part": the part's score and each question's outcome
 * from the answers on screen, with the rules a submit is scored by. Pure, so
 * the practice runner checks in the browser with no request; the check route
 * uses it too.
 */
export function checkPartAnswers(
  key: IeltsAnswerKey,
  part: number,
  answers: IeltsAnswers
): IeltsPartCheck {
  const result = scoreObjective(answerKeyForPart(key, part), answers)

  return {
    part,
    raw: result.raw,
    total: result.total,
    questions: result.perQuestion.map(
      ({ accepted, number, outcome, overLimit }) => ({
        accepted,
        number,
        outcome,
        overLimit,
      })
    ),
  }
}
