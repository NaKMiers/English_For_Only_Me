import { fireEvent, render } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'

import { buildCharCorrection } from '@/modules/dictation/correction'
import { setupDom } from '@/test/setupDom'

import { GuidedAnswerInput, insertNextHint } from './GuidedAnswerInput'

setupDom()

const WALL = 'As years passed and the wall grew, few returned home.'

function correctionFor(typed: string, expected = WALL) {
  return buildCharCorrection({
    action: 'check',
    expectedText: expected,
    typedAnswer: typed,
  })
}

function renderInput(props: Partial<Parameters<typeof GuidedAnswerInput>[0]>) {
  const onChange = vi.fn()
  const onCheck = vi.fn()
  const onReveal = vi.fn()
  const baseProps = {
    answerTextSize: 'large' as const,
    correction: null,
    expectedText: WALL,
    onChange,
    onCheck,
    onReveal,
    showAnswerImmediately: true,
    showFullAnswer: false,
    status: 'idle' as const,
    value: '',
    ...props,
  }
  const view = render(<GuidedAnswerInput {...baseProps} />)

  return {
    onchange: onChange,
    onChange,
    onCheck,
    onReveal,
    rerender: (nextProps: Partial<Parameters<typeof GuidedAnswerInput>[0]>) =>
      view.rerender(
        <GuidedAnswerInput
          {...baseProps}
          {...nextProps}
        />
      ),
    view,
  }
}

describe('insertNextHint', () => {
  test('sets the first hint when the draft is empty', () => {
    expect(insertNextHint('', 'Mengs')).toBe('Mengs')
    expect(insertNextHint('', 'Mengs', true)).toBe('Mengs ')
  })

  test('appends with a single space and trims trailing whitespace', () => {
    expect(insertNextHint('the ', 'Mengs')).toBe('the Mengs')
    expect(insertNextHint('the Mengs', 'Jiangs')).toBe('the Mengs Jiangs')
    expect(insertNextHint('the ', 'Mengs', true)).toBe('the Mengs ')
  })
})

describe('GuidedAnswerInput - display gating', () => {
  test('shows the answer line only after check when showAnswerImmediately is on', () => {
    const { view } = renderInput({
      correction: correctionFor('As years'),
      status: 'incorrect',
      value: 'As years',
    })

    expect(view.queryByTestId('answer-line')).not.toBeNull()
  })

  test('hides the answer line while the draft is edited after a wrong check', () => {
    const { view } = renderInput({
      correction: correctionFor('As years'),
      status: 'incorrect',
      value: 'As years p',
    })

    expect(view.queryByTestId('answer-line')).toBeNull()
  })

  test('hides the answer line when showAnswerImmediately is off', () => {
    const { view } = renderInput({
      correction: correctionFor('As years'),
      showAnswerImmediately: false,
      status: 'incorrect',
      value: 'As years',
    })

    expect(view.queryByTestId('answer-line')).toBeNull()
    // still announces the status for screen readers
    expect(view.getByRole('status').textContent).toBe('Incorrect')
  })

  test('announces "You are correct!" on a pass', () => {
    const { view } = renderInput({ status: 'correct' })

    expect(view.getByRole('status').textContent).toBe('You are correct!')
  })

  test('colors the typed answer green only while the segment is correct', () => {
    const { rerender, view } = renderInput({
      status: 'correct',
      value: WALL,
    })
    const textarea = view.getByLabelText('Type what you hear')

    expect(textarea.className).toContain('text-lesson-correct')

    rerender({ status: 'idle', value: `${WALL} edited` })

    expect(textarea.className).toContain('text-ink')
    expect(textarea.className).not.toContain('text-lesson-correct')
  })
})

describe('GuidedAnswerInput - boundary underline', () => {
  test('keeps the full draft and red-underlines the wrong character', () => {
    const typed = 'the prxbably'
    const correction = correctionFor(typed, 'the probably')
    const { view } = renderInput({
      correction,
      expectedText: 'the probably',
      status: 'incorrect',
      value: typed,
    })

    // Draft is preserved verbatim (no truncation to the boundary prefix).
    expect(
      (view.getByLabelText('Type what you hear') as HTMLTextAreaElement).value
    ).toBe(typed)

    // The wrong 'x' is drawn in its own red-underlined span in the mirror.
    const redChar = view
      .getAllByText('x')
      .find(node => node.className.includes('decoration-danger'))

    expect(redChar).toBeDefined()
  })

  test('a skipped word marks the gap and underlines nothing typed', () => {
    const expected = 'No contagion, because there is nothing to catch.'
    const typed = 'No contagion,  there is nothing to catch.'
    const { view } = renderInput({
      correction: correctionFor(typed, expected),
      expectedText: expected,
      status: 'incorrect',
      value: typed,
    })
    const textarea = view.getByLabelText(
      'Type what you hear'
    ) as HTMLTextAreaElement

    const mirror = view
      .getByTestId('missing-word-mark')
      .closest('[aria-hidden="true"]')

    // "there" is right, so no word or character is underlined in the mirror.
    expect(mirror?.textContent).toBe(typed)
    expect(mirror?.querySelector('[class*="underline"]')).toBeNull()
    // The answer line shows "because" in the dotted-amber "missing" style.
    const answerLine = view.getByTestId('answer-line')
    const missingChars = [
      ...answerLine.querySelectorAll('[class*="decoration-dotted"]'),
    ]

    expect(missingChars.map(node => node.textContent).join('')).toBe('because')
    expect(view.getByRole('status').textContent).toBe(
      'Incorrect - a word is missing'
    )
    // Caret parked in the gap, ready for the missing word.
    expect(textarea.selectionStart).toBe('No contagion, '.length)
  })

  test('drops the underline once the draft is edited away from the checked value', () => {
    const typed = 'the prxbably'
    const correction = correctionFor(typed, 'the probably')
    const { view } = renderInput({
      correction,
      expectedText: 'the probably',
      status: 'incorrect',
      value: 'the pr', // learner started fixing it
    })

    const redChar = view
      .queryAllByText('x')
      .find(node => node.className.includes('decoration-danger'))

    expect(redChar).toBeUndefined()
  })
})

describe('GuidedAnswerInput - keyboard', () => {
  test('Enter checks, Escape reveals', () => {
    const { view, onCheck, onReveal } = renderInput({ value: 'as years' })
    const textarea = view.getByLabelText('Type what you hear')

    fireEvent.keyDown(textarea, { key: 'Enter' })
    expect(onCheck).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(textarea, { key: 'Escape' })
    expect(onReveal).toHaveBeenCalledTimes(1)
  })

  test('Shift+Enter does not check (allows newline)', () => {
    const { view, onCheck } = renderInput({ value: 'as years' })

    fireEvent.keyDown(view.getByLabelText('Type what you hear'), {
      key: 'Enter',
      shiftKey: true,
    })
    expect(onCheck).not.toHaveBeenCalled()
  })

  test('hints show up front, before any Check happens', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const { view } = renderInput({
      correction: null,
      expectedText: meng,
      status: 'idle',
      value: '',
    })

    expect(view.getByText('Mengs')).toBeDefined()
    expect(view.getByText('Jiangs')).toBeDefined()
  })

  test('a manual hintWords override replaces the automatic hints', () => {
    // WALL has no automatic hints; the override forces these words to show.
    const { view } = renderInput({
      correction: null,
      expectedText: WALL,
      hintWords: ['years', 'wall'],
      status: 'idle',
      value: '',
    })

    expect(view.getByText('years')).toBeDefined()
    expect(view.getByText('wall')).toBeDefined()
  })

  test('an empty hintWords override shows no hints even with proper nouns', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const { view } = renderInput({
      correction: null,
      expectedText: meng,
      hintWords: [],
      status: 'idle',
      value: '',
    })

    expect(view.queryByText('Mengs')).toBeNull()
    expect(view.queryByText('Jiangs')).toBeNull()
  })

  test('undefined hintWords keeps the automatic hints', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const { view } = renderInput({
      correction: null,
      expectedText: meng,
      hintWords: undefined,
      status: 'idle',
      value: '',
    })

    expect(view.getByText('Mengs')).toBeDefined()
  })

  test('clicking any hint chip fills that word and hides it immediately, even out of order', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const correction = correctionFor('the', meng)
    const { onChange, rerender, view } = renderInput({
      correction,
      expectedText: meng,
      status: 'incorrect',
      value: 'the',
    })

    // Click the SECOND hint while the first ("Mengs") is still outstanding.
    fireEvent.click(view.getByText('Jiangs'))
    expect(onChange).toHaveBeenCalledWith('the Jiangs ')

    rerender({
      correction,
      expectedText: meng,
      status: 'incorrect',
      value: 'the Jiangs ',
    })

    expect(view.getByText('Mengs')).toBeDefined()
    expect(view.queryByText('Jiangs')).toBeNull()
  })

  test('a typed hint followed by punctuation still counts as typed', () => {
    const noor =
      "Morocco's Noor Power Plant, which will eventually cover roughly 30 square kilometers of the Sahara,"
    const typed = "Morocco's Noor Power Plant,"
    const { view } = renderInput({
      correction: correctionFor(typed, noor),
      expectedText: noor,
      status: 'incorrect',
      value: typed,
    })

    expect(view.queryByText('Plant')).toBeNull()
    expect(view.getByText('Sahara')).toBeDefined()
  })

  test('manual hints hide when typed with punctuation or a curly apostrophe', () => {
    const noor =
      "Morocco's Noor Power Plant, which will eventually cover roughly 30 square kilometers of the Sahara,"
    const typed = 'Morocco’s Noor Power Plant, which'
    const { view } = renderInput({
      correction: correctionFor(typed, noor),
      expectedText: noor,
      hintWords: ["Morocco's", 'Noor', 'Power', 'Plant', 'Sahara'],
      status: 'incorrect',
      value: typed,
    })

    expect(view.queryByText("Morocco's")).toBeNull()
    expect(view.queryByText('Plant')).toBeNull()
    expect(view.getByText('Sahara')).toBeDefined()
  })

  test('Tab fills the next hint while hints remain', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const { view, onChange } = renderInput({
      correction: correctionFor('the', meng),
      expectedText: meng,
      status: 'incorrect',
      value: 'the',
    })

    const event = fireEvent.keyDown(view.getByLabelText('Type what you hear'), {
      key: 'Tab',
    })

    expect(onChange).toHaveBeenCalledWith('the Mengs ')
    // preventDefault ran, so the focus did not move out
    expect(event).toBe(false)
  })

  test('Tab-filled hint disappears immediately, then reappears if deleted', () => {
    const meng = "the Mengs and their neighbors, the Jiangs, hadn't yet worry"
    const correction = correctionFor('the', meng)
    const { rerender, view } = renderInput({
      correction,
      expectedText: meng,
      status: 'incorrect',
      value: 'the',
    })

    expect(view.getByText('Mengs')).toBeDefined()
    expect(view.getByText('Jiangs')).toBeDefined()

    fireEvent.keyDown(view.getByLabelText('Type what you hear'), {
      key: 'Tab',
    })

    // Tab fill is reflected by the parent re-rendering with the new value.
    rerender({
      correction,
      expectedText: meng,
      status: 'incorrect',
      value: 'the Mengs ',
    })

    expect(view.queryByText('Mengs')).toBeNull()
    expect(view.getByText('Jiangs')).toBeDefined()

    // Backspacing the filled word brings its hint chip back.
    rerender({
      correction,
      expectedText: meng,
      status: 'incorrect',
      value: 'the',
    })

    expect(view.getByText('Mengs')).toBeDefined()
    expect(view.getByText('Jiangs')).toBeDefined()
  })

  test('Tab with no hints does not fill (focus escapes normally)', () => {
    const { view, onChange } = renderInput({
      correction: correctionFor('As years'),
      status: 'incorrect',
      value: 'As years',
    })

    const event = fireEvent.keyDown(view.getByLabelText('Type what you hear'), {
      key: 'Tab',
    })

    expect(onChange).not.toHaveBeenCalled()
    expect(event).toBe(true)
  })

  test('Shift+Tab always escapes even with hints', () => {
    const meng = 'the Mengs and Jiangs worried'
    const { view, onChange } = renderInput({
      correction: correctionFor('the', meng),
      expectedText: meng,
      status: 'incorrect',
      value: 'the',
    })

    fireEvent.keyDown(view.getByLabelText('Type what you hear'), {
      key: 'Tab',
      shiftKey: true,
    })

    expect(onChange).not.toHaveBeenCalled()
  })
})
