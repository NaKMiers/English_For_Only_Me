/** IELTS Listening has four parts per test. */
const PARTS_PER_TEST = 4

const CAM_SECTION = /^cam\s*0*(\d+)\b/i
const RECENT_SECTION = /^recent\s+actual\s+test\s+(\d+)\s*(?:to|-)?\s*(\d+)\b/i

function testAndPart(order: number) {
  return {
    test: Math.floor(order / PARTS_PER_TEST) + 1,
    part: (order % PARTS_PER_TEST) + 1,
  }
}

/**
 * The series label an IELTS lesson carries on the source site, worked out
 * from its section and its position in it (test 1 part 1 is order 0):
 *
 *   "Cam 21 (2026)", order 5                -> "Cam 21 - Test 2 - Part 2"
 *   "Recent Actual Test 29 To 34", order 5  -> "IELTS Recent Actual Test 30 - Part 2"
 *
 * Null for any other section, or an order the section cannot hold.
 */
export function ieltsLessonLabel(
  sectionTitle: string,
  order: number
): string | null {
  if (!Number.isInteger(order) || order < 0) return null

  const title = sectionTitle.trim()
  const cam = CAM_SECTION.exec(title)

  if (cam) {
    const { test, part } = testAndPart(order)

    return `Cam ${Number(cam[1])} - Test ${test} - Part ${part}`
  }

  const recent = RECENT_SECTION.exec(title)

  if (recent) {
    const first = Number(recent[1])
    const last = Number(recent[2])
    const { test, part } = testAndPart(order)
    const testNumber = first + test - 1

    if (last < first || testNumber > last) return null

    return `IELTS Recent Actual Test ${testNumber} - Part ${part}`
  }

  return null
}

/**
 * "cam21-test-1-part-2" in an audio public id -> "Cam 21 - Test 1 - Part 2".
 * Used to check the label worked out from the order against the file's name.
 */
export function camLabelFromPublicId(publicId: string | null): string | null {
  const match = /cam(\d+)-test-(\d+)-part-(\d+)$/i.exec(publicId ?? '')

  return match
    ? `Cam ${Number(match[1])} - Test ${Number(match[2])} - Part ${Number(match[3])}`
    : null
}
