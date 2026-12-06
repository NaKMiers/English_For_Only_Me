import 'server-only'

import { buildCourseLookup } from './courseLookup'
import type { GrammarUnit } from './types'
import { UNIT_01 } from './units/u01'
import { UNIT_02 } from './units/u02'
import { UNIT_03 } from './units/u03'
import { UNIT_04 } from './units/u04'
import { UNIT_05 } from './units/u05'
import { UNIT_06 } from './units/u06'
import { UNIT_07 } from './units/u07'
import { UNIT_08 } from './units/u08'
import { UNIT_09 } from './units/u09'
import { UNIT_10 } from './units/u10'
import { UNIT_11 } from './units/u11'
import { UNIT_12 } from './units/u12'
import { UNIT_13 } from './units/u13'
import { UNIT_14 } from './units/u14'
import { UNIT_15 } from './units/u15'
import { UNIT_16 } from './units/u16'
import { UNIT_17 } from './units/u17'
import { UNIT_18 } from './units/u18'
import { UNIT_19 } from './units/u19'
import { UNIT_20 } from './units/u20'
import { UNIT_21 } from './units/u21'
import { UNIT_22 } from './units/u22'
import { UNIT_23 } from './units/u23'
import { UNIT_24 } from './units/u24'
import { UNIT_25 } from './units/u25'
import { UNIT_26 } from './units/u26'
import { UNIT_27 } from './units/u27'
import { UNIT_28 } from './units/u28'
import { UNIT_29 } from './units/u29'
import { UNIT_30 } from './units/u30'
import { UNIT_31 } from './units/u31'
import { UNIT_32 } from './units/u32'
import { UNIT_33 } from './units/u33'
import { UNIT_34 } from './units/u34'
import { UNIT_35 } from './units/u35'
import { UNIT_36 } from './units/u36'

/**
 * The whole course, in path order: units are grouped by CEFR level (A1 to C2),
 * so a unit's position here must match its `order` field. Ids keep the order
 * they were written in (u13+ were added later), which is why they interleave.
 * Server-only: pages hand the client one lesson's cards (or the path view
 * model) as props, so ~3,000 cards of text never ship in the JS bundle.
 */
export const GRAMMAR_COURSE: GrammarUnit[] = [
  UNIT_01,
  UNIT_13,
  UNIT_02,
  UNIT_14,
  UNIT_03,
  UNIT_15,
  UNIT_04,
  UNIT_16,
  UNIT_05,
  UNIT_17,
  UNIT_06,
  UNIT_18,
  UNIT_07,
  UNIT_19,
  UNIT_08,
  UNIT_20,
  UNIT_09,
  UNIT_21,
  UNIT_10,
  UNIT_22,
  UNIT_23,
  UNIT_11,
  UNIT_24,
  UNIT_25,
  UNIT_26,
  UNIT_27,
  UNIT_28,
  UNIT_29,
  UNIT_12,
  UNIT_30,
  UNIT_31,
  UNIT_32,
  UNIT_33,
  UNIT_34,
  UNIT_35,
  UNIT_36,
]

/**
 * Renamed lesson/card ids, old -> new. Progress and miss rows are keyed on ids,
 * so a rename without an alias here would silently orphan a learner's stars.
 */
export const COURSE_ID_ALIASES: Record<string, string> = {}

export const grammarCourse = buildCourseLookup(
  GRAMMAR_COURSE,
  COURSE_ID_ALIASES
)
