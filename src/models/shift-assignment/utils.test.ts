import { describe, expect, test } from 'vitest'

import type { TCycleDayTimes } from '@/models/shift-pattern/utils'

import {
  findOverlappingPeriods,
  findShiftConflict,
  getCycleDay,
  getRotationStage,
  groupStageMembers,
  listFirstWeekDaysOff,
  planEveClosings,
  planLinkReplacement,
  planPeriods,
  resolveDay,
  resolveDays,
  type TNewLink,
  type TShiftAdjustmentInput,
  type TShiftAssignmentInput
} from './utils'

const isHolidayOff = (): boolean => false

const OFF: TCycleDayTimes = {
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
}

const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

const work = (...times: string[]): TCycleDayTimes => ({
  ...OFF,
  ...Object.fromEntries(
    times.map((time, index) => [
      ['entry1', 'exit1', 'entry2', 'exit2', 'entry3', 'exit3'][index],
      toMinutes(time)
    ])
  )
})

const pairs = (...times: string[]): { entry: number; exit: number }[] =>
  Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: toMinutes(times[index * 2]),
    exit: toMinutes(times[index * 2 + 1])
  }))

const version = (
  startDate: string,
  days: TCycleDayTimes[]
): TShiftAssignmentInput['shiftPattern']['versions'][number] => ({
  id: `version-${startDate}`,
  startDate,
  cycleLength: days.length,
  shiftPatternId: 'pattern',
  preAssignedBreak: false,
  rotationStages: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  periods: [],
  variantDays: [],
  days: days.map((day, index) => ({
    ...day,
    normalMinutes: null,
    id: `day-${startDate}-${index}`,
    cycleDay: index + 1,
    versionId: `version-${startDate}`,
    createdAt: new Date(),
    updatedAt: new Date()
  }))
})

const assignment = ({
  patternEndDate = null,
  ...data
}: Partial<Omit<TShiftAssignmentInput, 'shiftPattern'>> & {
  versions: TShiftAssignmentInput['shiftPattern']['versions']
  patternEndDate?: string | null
}): TShiftAssignmentInput => ({
  id: 'assignment',
  startDate: '2026-11-02',
  endDate: null,
  cycleStartDay: 1,
  ...data,
  shiftPattern: {
    monthlyCompensation: false,
    compensatedHolidays: false,
    dailyLimit: null,
    endDate: patternEndDate,
    versions: data.versions.toSorted((a, b) =>
      b.startDate.localeCompare(a.startDate)
    )
  }
})

const MORNING = work('08:00', '12:00')
const AFTERNOON = work('13:00', '17:00')

// 12x36: works on day 1 of the cycle, rests on day 2
const TWELVE_BY_THIRTY_SIX = [work('07:00', '19:00'), OFF]

describe('getCycleDay', () => {
  test('Advances one cycle day per date from the start day and wraps around the cycle', () => {
    const link = { startDate: '2026-11-02', cycleStartDay: 3 }

    expect(getCycleDay(link, 4, '2026-11-02')).toBe(3)
    expect(getCycleDay(link, 4, '2026-11-03')).toBe(4)
    expect(getCycleDay(link, 4, '2026-11-04')).toBe(1)
    expect(getCycleDay(link, 4, '2026-11-01')).toBe(2)
  })
})

describe('resolveDay on a holiday off', () => {
  // Sunday to Saturday, with a shorter Saturday
  const WEEK = [OFF, MORNING, MORNING, MORNING, MORNING, MORNING, AFTERNOON]
  const link = assignment({
    startDate: '2026-11-01',
    versions: [version('2026-01-01', WEEK)]
  })
  const SATURDAY = '2026-11-07'
  const resolve = (
    date: string,
    adjustments: Parameters<typeof resolveDay>[0]['adjustments'] = [],
    assignments = [link]
  ): ReturnType<typeof resolveDay> =>
    resolveDay({ date, assignments, adjustments, isHolidayOff: () => true })

  test('Turns a workday off, keeping its usual minutes for the credited rest', () => {
    expect(resolve(SATURDAY)).toMatchObject({
      kind: 'off',
      holidayOff: true,
      adjusted: false,
      pairs: [],
      normalMinutes: 0,
      usualMinutes: 240
    })
  })

  test('Leaves a day off of the schedule as a rest', () => {
    expect(resolve('2026-11-01')).toMatchObject({
      kind: 'off',
      holidayOff: false
    })
  })

  test('Works by the adjustment, with the times of the day in place of the most frequent ones', () => {
    expect(
      resolve(SATURDAY, [
        { date: SATURDAY, kind: 'work', shiftAssignmentId: link.id, ...OFF }
      ])
    ).toMatchObject({
      kind: 'work',
      holidayOff: false,
      pairs: pairs('13:00', '17:00')
    })
    expect(
      resolve(SATURDAY, [
        {
          date: SATURDAY,
          kind: 'custom',
          shiftAssignmentId: null,
          ...work('08:00', '12:00')
        }
      ])
    ).toMatchObject({ kind: 'work', pairs: pairs('08:00', '12:00') })
  })

  test('Keeps the 12x36 working on the holidays its pay covers', () => {
    const covered = {
      ...link,
      shiftPattern: { ...link.shiftPattern, compensatedHolidays: true }
    }
    expect(resolve(SATURDAY, [], [covered])).toMatchObject({
      kind: 'work',
      holidayOff: false
    })
  })
})

describe('resolveDay', () => {
  test('Follows the cycle from the day the employee starts in', () => {
    const assignments = [
      assignment({
        cycleStartDay: 2,
        versions: [version('2026-01-01', TWELVE_BY_THIRTY_SIX)]
      })
    ]

    expect(
      resolveDays({
        isHolidayOff,
        initialDate: '2026-11-02',
        finalDate: '2026-11-04',
        assignments,
        adjustments: []
      }).map(({ kind }) => kind)
    ).toEqual(['off', 'work', 'off'])
  })

  test('Gives two employees on the same pattern a different day off by their start day', () => {
    const versions = [version('2026-01-01', TWELVE_BY_THIRTY_SIX)]
    const first = resolveDay({
      isHolidayOff,
      date: '2026-11-02',
      assignments: [assignment({ cycleStartDay: 1, versions })],
      adjustments: []
    })
    const second = resolveDay({
      isHolidayOff,
      date: '2026-11-02',
      assignments: [assignment({ cycleStartDay: 2, versions })],
      adjustments: []
    })

    expect(first.kind).toBe('work')
    expect(second.kind).toBe('off')
  })

  test('Uses the times of the version in effect on the date', () => {
    const assignments = [
      assignment({
        versions: [
          version('2026-01-01', [work('08:00', '17:00')]),
          version('2026-11-10', [work('08:00', '16:00')])
        ]
      })
    ]

    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-09',
        assignments,
        adjustments: []
      }).pairs
    ).toEqual(pairs('08:00', '17:00'))
    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-10',
        assignments,
        adjustments: []
      }).pairs
    ).toEqual(pairs('08:00', '16:00'))
  })

  test('Leaves the days outside every link unassigned', () => {
    const assignments = [
      assignment({
        startDate: '2026-11-02',
        endDate: '2026-11-05',
        versions: [version('2026-01-01', [MORNING])]
      })
    ]

    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-01',
        assignments,
        adjustments: []
      }).kind
    ).toBe('unassigned')
    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-06',
        assignments,
        adjustments: []
      }).kind
    ).toBe('unassigned')
  })

  test('Leaves the days after the end of the pattern unassigned, even on a link without an end', () => {
    const assignments = [
      assignment({
        startDate: '2026-11-02',
        patternEndDate: '2026-11-05',
        versions: [version('2026-01-01', [MORNING])]
      })
    ]

    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-05',
        assignments,
        adjustments: []
      }).kind
    ).toBe('work')
    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-06',
        assignments,
        adjustments: []
      })
    ).toMatchObject({ kind: 'unassigned', scheduledKind: 'unassigned' })
  })

  test('Adds up the pairs of the patterns in effect on the same day, in order', () => {
    const assignments = [
      assignment({
        id: 'afternoon',
        versions: [version('2026-01-01', [AFTERNOON])]
      }),
      assignment({
        id: 'morning',
        versions: [version('2026-01-01', [MORNING])]
      })
    ]

    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-03',
        assignments,
        adjustments: []
      })
    ).toEqual({
      date: '2026-11-03',
      kind: 'work',
      pairs: pairs('08:00', '12:00', '13:00', '17:00'),
      adjusted: false,
      scheduledKind: 'work',
      usualMinutes: 480,
      normalMinutes: 480,
      holidayOff: false,
      preAssignedBreaks: [],
      monthlyCompensation: false,
      compensatedHolidays: false,
      dailyLimit: null
    })
  })

  test('Covers the holidays of a day when a pattern in effect has them covered by its pay', () => {
    const twelveByThirtySix = assignment({
      id: '12x36',
      versions: [version('2026-01-01', TWELVE_BY_THIRTY_SIX)]
    })
    const assignments = [
      {
        ...twelveByThirtySix,
        shiftPattern: {
          ...twelveByThirtySix.shiftPattern,
          monthlyCompensation: true,
          compensatedHolidays: true,
          dailyLimit: null
        }
      }
    ]

    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-03',
        assignments,
        adjustments: []
      })
    ).toMatchObject({ kind: 'off', compensatedHolidays: true })
    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-10-01',
        assignments,
        adjustments: []
      })
    ).toMatchObject({ kind: 'unassigned', compensatedHolidays: false })
  })

  test('Keeps the workday of the patterns without the adjustment, or their usual one on a day off', () => {
    const assignments = [
      assignment({
        versions: [
          version('2026-01-01', [
            work('08:00', '12:00', '13:00', '17:00'),
            work('08:00', '12:00', '13:00', '17:00'),
            work('08:00', '12:00'),
            OFF
          ])
        ]
      })
    ]
    const adjustments: TShiftAdjustmentInput[] = [
      {
        date: '2026-11-02',
        kind: 'custom',
        shiftAssignmentId: null,
        ...work('08:00', '12:00')
      }
    ]

    const days = resolveDays({
      isHolidayOff,
      initialDate: '2026-11-02',
      finalDate: '2026-11-05',
      assignments,
      adjustments
    })

    expect(days.map(({ usualMinutes }) => usualMinutes)).toEqual([
      480, 480, 240, 480
    ])
  })

  test('Follows the adjustment of the day over the patterns', () => {
    const assignments = [
      assignment({
        versions: [
          version('2026-01-01', [
            work('08:00', '12:00', '13:00', '17:00'),
            work('08:00', '12:00'),
            work('08:00', '12:00', '13:00', '17:00'),
            OFF
          ])
        ]
      })
    ]
    const adjustment = (
      date: string,
      data: Partial<TShiftAdjustmentInput>
    ): TShiftAdjustmentInput => ({
      date,
      kind: 'off',
      shiftAssignmentId: null,
      ...OFF,
      ...data
    })
    const adjustments = [
      adjustment('2026-11-02', { kind: 'off' }),
      adjustment('2026-11-05', {
        kind: 'work',
        shiftAssignmentId: 'assignment'
      }),
      adjustment('2026-11-06', { kind: 'custom', ...work('10:00', '14:00') })
    ]

    const days = resolveDays({
      isHolidayOff,
      initialDate: '2026-11-02',
      finalDate: '2026-11-06',
      assignments,
      adjustments
    })
    const [off, swapped, custom] = [days[0], days[3], days[4]]

    expect(off).toMatchObject({
      kind: 'off',
      scheduledKind: 'work',
      pairs: [],
      adjusted: true
    })
    expect(swapped).toMatchObject({
      kind: 'work',
      scheduledKind: 'off',
      pairs: pairs('08:00', '12:00', '13:00', '17:00'),
      adjusted: true
    })
    expect(custom).toMatchObject({
      kind: 'work',
      pairs: pairs('10:00', '14:00'),
      adjusted: true
    })
  })
})

const link = (
  days: TCycleDayTimes[],
  data: Partial<Omit<TShiftAssignmentInput, 'shiftPattern'>> = {}
): TShiftAssignmentInput =>
  assignment({ ...data, versions: [version('2026-01-01', days)] })

const NIGHT: TCycleDayTimes = {
  ...OFF,
  entry1: toMinutes('22:00'),
  exit1: toMinutes('06:00') + 1440
}

const FULL_DAY = work('08:00', '12:00', '13:00', '17:00')

const LUNCH = { start: toMinutes('12:00'), end: toMinutes('13:00') }

const preAssigned = (
  startDate: string,
  days: TCycleDayTimes[]
): ReturnType<typeof version> => ({
  ...version(startDate, days),
  preAssignedBreak: true
})

const getPreAssignedBreaks = (
  assignments: TShiftAssignmentInput[],
  adjustment?: Partial<TShiftAdjustmentInput>,
  date = '2026-11-03'
): { start: number; end: number }[] =>
  resolveDay({
    isHolidayOff,
    date,
    assignments,
    adjustments: adjustment
      ? [{ ...OFF, date, kind: 'off', shiftAssignmentId: null, ...adjustment }]
      : []
  }).preAssignedBreaks

describe('resolveDay with the pre-assigned break', () => {
  test('Follows the option of the version in effect', () => {
    const versions = [
      version('2026-01-01', [FULL_DAY]),
      preAssigned('2026-11-10', [FULL_DAY])
    ]
    const assignments = [assignment({ versions })]

    expect(getPreAssignedBreaks(assignments)).toEqual([])
    expect(getPreAssignedBreaks(assignments, undefined, '2026-11-10')).toEqual([
      LUNCH
    ])
  })

  test('Leaves out the time between two patterns', () => {
    const morning = preAssigned('2026-01-01', [MORNING])
    const afternoon = preAssigned('2026-01-01', [AFTERNOON])
    const assignments = [
      assignment({ versions: [morning] }),
      assignment({ id: 'afternoon', versions: [afternoon] })
    ]

    expect(getPreAssignedBreaks(assignments)).toEqual([])
  })

  test('Leaves out a break another pattern works in', () => {
    const fullDay = preAssigned('2026-01-01', [FULL_DAY])
    const lunch = version('2026-01-01', [work('12:00', '12:30')])
    const assignments = [
      assignment({ versions: [fullDay] }),
      assignment({ id: 'lunch', versions: [lunch] })
    ]

    expect(getPreAssignedBreaks(assignments)).toEqual([])
  })

  test('Takes the breaks of the adjustment of the day', () => {
    const versions = [preAssigned('2026-01-01', [FULL_DAY])]
    const assignments = [assignment({ versions })]

    expect(getPreAssignedBreaks(assignments, { kind: 'off' })).toEqual([])
    expect(
      getPreAssignedBreaks(assignments, {
        kind: 'custom',
        ...work('08:00', '11:00', '11:30', '14:00')
      })
    ).toEqual([{ start: 11 * 60, end: 11 * 60 + 30 }])
    expect(
      getPreAssignedBreaks(assignments, {
        kind: 'work',
        shiftAssignmentId: 'assignment'
      })
    ).toEqual([LUNCH])
  })
})

const workAdjustment = (date: string): TShiftAdjustmentInput => ({
  date,
  kind: 'work',
  shiftAssignmentId: 'assignment',
  ...OFF
})

describe('resolveDay with fixed days off', () => {
  // A weekly pattern from Monday: 8 hours on weekdays, 4 on Saturday and Sunday off
  const weekly = version('2026-01-05', [
    ...Array.from({ length: 5 }, () =>
      work('08:00', '12:00', '13:00', '17:00')
    ),
    work('08:00', '12:00'),
    OFF
  ])

  test('Treats a fixed day off as a day off of the pattern', () => {
    const days = resolveDays({
      isHolidayOff,
      initialDate: '2026-11-02',
      finalDate: '2026-11-08',
      // Wednesday
      assignments: [assignment({ versions: [weekly], daysOff: [3] })],
      adjustments: []
    })

    expect(days.map(({ kind }) => kind)).toEqual([
      'work',
      'work',
      'off',
      'work',
      'work',
      'work',
      'off'
    ])
    expect(days[2].scheduledKind).toBe('off')
  })

  test('Follows the times of the weekday on a fixed day off worked, and the usual workday on another day off', () => {
    // Saturday
    const assignments = [assignment({ versions: [weekly], daysOff: [6] })]

    const [saturday, sunday] = resolveDays({
      isHolidayOff,
      initialDate: '2026-11-07',
      finalDate: '2026-11-08',
      assignments,
      adjustments: [workAdjustment('2026-11-07'), workAdjustment('2026-11-08')]
    })

    expect(saturday.pairs).toEqual(pairs('08:00', '12:00'))
    expect(sunday.pairs).toEqual(pairs('08:00', '12:00', '13:00', '17:00'))
    expect(
      resolveDay({
        isHolidayOff,
        date: '2026-11-07',
        assignments,
        adjustments: []
      }).usualMinutes
    ).toBe(240)
  })

  test('Finds no conflict on a fixed day off, where the pattern has no times', () => {
    const morning = assignment({ versions: [version('2026-01-05', [MORNING])] })
    const other = {
      ...assignment({ versions: [version('2026-01-05', [MORNING])] }),
      id: 'other',
      // Every day but Monday
      daysOff: [0, 2, 3, 4, 5, 6]
    }
    expect(findShiftConflict(other, [morning])).toMatchObject({
      reason: 'overlap'
    })
    expect(findShiftConflict(other, [{ ...morning, daysOff: [1] }])).toBeNull()
  })
})

describe('findShiftConflict', () => {
  test('Accepts patterns in effect together whose times fit the same days', () => {
    const afternoon = link([AFTERNOON], { id: 'other' })

    expect(findShiftConflict(link([MORNING]), [afternoon])).toBeNull()
  })

  test('Finds the first day the times of the patterns overlap', () => {
    const lateMorning = work('11:00', '14:00')
    const morning = link([MORNING], { id: 'other' })

    expect(findShiftConflict(link([OFF, OFF, lateMorning]), [morning])).toEqual(
      { date: '2026-11-04', reason: 'overlap' }
    )
  })

  test('Finds a day with more pairs than a day holds', () => {
    const edges = work('06:00', '07:00', '18:00', '19:00')
    const fullDay = link([work('08:00', '12:00', '13:00', '17:00')], {
      id: 'other'
    })

    expect(findShiftConflict(link([edges]), [fullDay])).toEqual({
      date: '2026-11-02',
      reason: 'too-many-pairs'
    })
  })

  test('Finds a shift that starts before the night shift of the day before ends', () => {
    const early = work('05:00', '09:00')
    const night = link([NIGHT, OFF], { id: 'other', startDate: '2026-11-01' })

    expect(findShiftConflict(link([early, OFF]), [night])).toEqual({
      date: '2026-11-02',
      reason: 'overlap'
    })
  })

  test('Ignores the links that ended before the new one starts', () => {
    const ended = link([MORNING], {
      id: 'other',
      startDate: '2026-10-01',
      endDate: '2026-11-01'
    })

    expect(findShiftConflict(link([MORNING]), [ended])).toBeNull()
  })

  test('Ignores the links whose pattern ended before the new one starts', () => {
    const ended = assignment({
      id: 'other',
      startDate: '2026-10-01',
      patternEndDate: '2026-11-01',
      versions: [version('2026-01-01', [MORNING])]
    })

    expect(findShiftConflict(link([MORNING]), [ended])).toBeNull()
  })
})

const period = (
  id: string,
  startDate: string,
  endDate: string | null,
  patternEndDate: string | null = null
): {
  id: string
  startDate: string
  endDate: string | null
  shiftPattern: { endDate: string | null }
} => ({ id, startDate, endDate, shiftPattern: { endDate: patternEndDate } })

describe('planEveClosings', () => {
  test('ends on the eve the links in effect on the start', () => {
    const closings = planEveClosings(
      [
        period('open', '2026-01-01', null),
        period('ends-later', '2026-01-01', '2026-12-31'),
        period('ends-on-start', '2026-01-01', '2026-03-01')
      ],
      '2026-03-01'
    )
    expect(
      closings.map(({ before, after }) => [before.id, after.endDate])
    ).toEqual([
      ['open', '2026-02-28'],
      ['ends-later', '2026-02-28'],
      ['ends-on-start', '2026-02-28']
    ])
  })

  test('leaves the links already ended before the start', () => {
    expect(
      planEveClosings(
        [
          period('ended', '2026-01-01', '2026-02-28'),
          period('pattern-ended', '2026-01-01', null, '2026-02-15')
        ],
        '2026-03-01'
      )
    ).toEqual([])
  })

  test('leaves the links that start on the start or later', () => {
    expect(
      planEveClosings(
        [
          period('same-day', '2026-03-01', null),
          period('later', '2026-04-01', null)
        ],
        '2026-03-01'
      )
    ).toEqual([])
  })
})

describe('listFirstWeekDaysOff', () => {
  // 5x2: works on days 1 to 5, rests on days 6 and 7
  const fiveByTwo = version('2026-01-01', [
    MORNING,
    MORNING,
    MORNING,
    MORNING,
    MORNING,
    OFF,
    OFF
  ])

  test('lists the dates of the first week that fall on a day off', () => {
    // 2026-03-02 is a Monday, so day 1 gives Saturday and Sunday off
    expect(
      listFirstWeekDaysOff({
        version: fiveByTwo,
        startDate: '2026-03-02',
        cycleStartDay: 1
      })
    ).toEqual(['2026-03-07', '2026-03-08'])
  })

  test('moves the days off with the cycle day of the start', () => {
    expect(
      listFirstWeekDaysOff({
        version: fiveByTwo,
        startDate: '2026-03-02',
        cycleStartDay: 6
      })
    ).toEqual(['2026-03-02', '2026-03-03'])
  })

  test('adds the fixed days off', () => {
    expect(
      listFirstWeekDaysOff({
        version: fiveByTwo,
        startDate: '2026-03-02',
        cycleStartDay: 1,
        // Wednesday
        daysOff: [3]
      })
    ).toEqual(['2026-03-04', '2026-03-07', '2026-03-08'])
  })

  test('repeats a shorter cycle within the week', () => {
    expect(
      listFirstWeekDaysOff({
        version: version('2026-01-01', TWELVE_BY_THIRTY_SIX),
        startDate: '2026-03-02',
        cycleStartDay: 1
      })
    ).toEqual(['2026-03-03', '2026-03-05', '2026-03-07'])
  })
})

const withVariants = (
  base: TShiftAssignmentInput['shiftPattern']['versions'][number],
  {
    rotationStages = 0,
    periods = [],
    variants = []
  }: {
    rotationStages?: number
    periods?: { startDay: number; endDay: number }[]
    variants?: {
      period: number | null
      stage: number | null
      days: Record<number, TCycleDayTimes>
      normalMinutes?: number | null
    }[]
  }
): TShiftAssignmentInput['shiftPattern']['versions'][number] => ({
  ...base,
  rotationStages,
  periods: periods.map((item, index) => ({
    ...item,
    id: `period-${index + 1}`,
    position: index + 1,
    versionId: base.id,
    createdAt: new Date(),
    updatedAt: new Date(),
    months: []
  })),
  variantDays: variants.flatMap(
    ({ period, stage, days, normalMinutes = null }) =>
      Object.entries(days).map(([cycleDay, times]) => ({
        ...times,
        id: `variant-${period}-${stage}-${cycleDay}`,
        period,
        stage,
        cycleDay: Number(cycleDay),
        normalMinutes,
        versionId: base.id,
        createdAt: new Date(),
        updatedAt: new Date()
      }))
  )
})

describe('getRotationStage', () => {
  const link = { startDate: '2027-11-15', rotationStage: 2, stages: [] }

  test('Advances one stage a month from the stage of the start, over the turn of the year', () => {
    expect(getRotationStage(link, 3, '2027-11-01')).toBe(2)
    expect(getRotationStage(link, 3, '2027-12-01')).toBe(3)
    expect(getRotationStage(link, 3, '2028-01-01')).toBe(1)
    expect(getRotationStage(link, 3, '2028-02-01')).toBe(2)
  })

  test('Continues from the last mark at or before the month', () => {
    const marked = {
      ...link,
      stages: [{ month: '2028-01-01', stage: 3 }]
    }

    expect(getRotationStage(marked, 3, '2027-12-01')).toBe(3)
    expect(getRotationStage(marked, 3, '2028-01-01')).toBe(3)
    expect(getRotationStage(marked, 3, '2028-02-01')).toBe(1)
  })

  test('Starts a link without a stage in stage A, and gives none without a rotation', () => {
    expect(
      getRotationStage(
        { startDate: '2027-11-15', rotationStage: null },
        2,
        '2027-12-01'
      )
    ).toBe(2)
    expect(getRotationStage(link, 0, '2027-12-01')).toBeNull()
  })
})

describe('resolveDay with periods and the monthly rotation', () => {
  // Two weeks that alternate (Monday to Friday) and two stages that alternate each month
  const twoWeeks = withVariants(
    version('2027-01-04', [
      ...Array.from({ length: 5 }, () =>
        work('08:00', '12:00', '13:00', '17:00')
      ),
      OFF,
      OFF,
      ...Array.from({ length: 5 }, () =>
        work('10:00', '14:00', '15:00', '19:00')
      ),
      OFF,
      OFF
    ]),
    {
      rotationStages: 2,
      periods: [{ startDay: 27, endDay: 10 }],
      variants: [
        {
          period: 1,
          stage: null,
          days: { 1: work('07:00', '12:00', '13:00', '17:00') },
          normalMinutes: 480
        },
        {
          period: null,
          stage: 2,
          days: { 1: work('12:00', '16:00', '17:00', '21:00') }
        }
      ]
    }
  )
  const link = assignment({
    startDate: '2027-01-04',
    rotationStage: 1,
    versions: [twoWeeks]
  })

  test('Follows the weekly rotation and the stage of the month', () => {
    // Monday, January 18, 2027: day 1 of the cycle, stage A, outside the period
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-01-18',
        assignments: [link],
        adjustments: []
      }).pairs
    ).toEqual(pairs('08:00', '12:00', '13:00', '17:00'))
    // Monday, February 15, 2027: day 1 of the cycle, stage B
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-02-15',
        assignments: [link],
        adjustments: []
      }).pairs
    ).toEqual(pairs('12:00', '16:00', '17:00', '21:00'))
    // Monday, February 22, 2027: day 8 of the cycle, the second week
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-02-22',
        assignments: [link],
        adjustments: []
      }).pairs
    ).toEqual(pairs('10:00', '14:00', '15:00', '19:00'))
  })

  test('Takes the times of the period, with the planned overtime beyond the normal load', () => {
    // Monday, March 1, 2027: day 1 of the cycle, inside the period from February 27
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-03-01',
        assignments: [link],
        adjustments: []
      })
    ).toMatchObject({
      pairs: pairs('07:00', '12:00', '13:00', '17:00'),
      normalMinutes: 480
    })
  })

  test('Keeps in a period that runs into the next month the stage of the month it starts', () => {
    const stageOnly = assignment({
      startDate: '2027-01-04',
      rotationStage: 1,
      versions: [
        withVariants(twoWeeks, {
          rotationStages: 2,
          periods: [{ startDay: 27, endDay: 10 }],
          variants: [
            {
              period: 1,
              stage: 2,
              days: { 1: work('06:00', '12:00') }
            }
          ]
        })
      ]
    })

    // Monday, February 1, 2027, stage B of the month, but inside the period started in January (stage A)
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-02-01',
        assignments: [stageOnly],
        adjustments: []
      }).pairs
    ).toEqual(pairs('08:00', '12:00', '13:00', '17:00'))
    // Monday, March 1, 2027, inside the period started in February (stage B)
    expect(
      resolveDay({
        isHolidayOff,
        date: '2027-03-01',
        assignments: [stageOnly],
        adjustments: []
      }).pairs
    ).toEqual(pairs('06:00', '12:00'))
  })
})

describe('groupStageMembers', () => {
  const rotation = withVariants(
    version('2027-01-04', [work('08:00', '12:00')]),
    {
      rotationStages: 3
    }
  )
  const link = (
    id: string,
    rotationStage: number
  ): TShiftAssignmentInput & { id: string } => ({
    ...assignment({
      startDate: '2027-01-04',
      rotationStage,
      versions: [rotation]
    }),
    id
  })

  test('Lists who is in each stage of the month, the empty stages included', () => {
    expect(
      groupStageMembers(
        [link('ana', 1), link('bruno', 1), link('carla', 2)],
        '2027-02-10'
      )
    ).toEqual([
      { stage: 1, assignmentIds: [] },
      { stage: 2, assignmentIds: ['ana', 'bruno'] },
      { stage: 3, assignmentIds: ['carla'] }
    ])
  })
})

describe('planLinkReplacement', () => {
  const rotation = {
    id: 'pattern',
    versions: [
      {
        ...version('2026-01-01', [MORNING, MORNING, AFTERNOON]),
        rotationStages: 2
      }
    ]
  }
  // Day 1 of the cycle on 2026-03-02, in the stage A of March
  const link = {
    shiftPatternId: 'pattern',
    startDate: '2026-03-02',
    endDate: null,
    cycleStartDay: 1,
    rotationStage: 1,
    daysOff: [3]
  }
  const next = {
    shiftPattern: rotation,
    startDate: '2026-04-01',
    endDate: null,
    cycleStartDay: 1,
    rotationStage: 2,
    daysOff: [3]
  }

  test('Keeps the link that already gives the same days from the new start', () => {
    expect(planLinkReplacement([link], next)).toEqual({
      isUnchanged: true,
      ended: [],
      removed: []
    })
  })

  test('Replaces a link of the same pattern with another cycle day, stage or fixed day off', () => {
    for (const change of [
      { cycleStartDay: 2 },
      { rotationStage: 1 },
      { daysOff: [5] },
      { endDate: '2026-12-31' }
    ]) {
      expect(planLinkReplacement([link], { ...next, ...change })).toEqual({
        isUnchanged: false,
        ended: [link],
        removed: []
      })
    }
  })

  test('Ends the links in effect, removes the later ones and leaves the ones already ended', () => {
    const ended = { ...link, startDate: '2026-01-05', endDate: '2026-03-01' }
    const later = { ...link, startDate: '2026-06-01' }

    expect(
      planLinkReplacement(
        [ended, { ...link, endDate: '2026-05-31' }, later],
        next
      )
    ).toEqual({
      isUnchanged: false,
      ended: [{ ...link, endDate: '2026-05-31' }],
      removed: [later]
    })
  })
})

describe('findOverlappingPeriods', () => {
  test('Points at the periods that start inside an earlier one', () => {
    expect(
      findOverlappingPeriods([
        { startDate: '2026-03-10', endDate: '2026-03-20' },
        { startDate: '2026-03-01', endDate: '2026-03-10' },
        { startDate: '2026-03-21', endDate: null },
        { startDate: '2026-05-01', endDate: '2026-05-02' }
      ])
    ).toEqual([0, 3])
  })

  test('Points at only one of two periods that start on the same day', () => {
    const period = { startDate: '2026-03-10', endDate: null }

    expect(findOverlappingPeriods([period, period])).toEqual([1])
  })
})

// A cycle of 3 days with 2 stages, on day 1 on 2026-03-02 and in the first stage in March
const ROTATION = {
  id: 'pattern',
  versions: [
    {
      ...version('2026-01-01', [MORNING, MORNING, AFTERNOON]),
      rotationStages: 2
    }
  ]
}

const createCut = (
  startDate: string,
  endDate: string | null
): { startDate: string; endDate: string | null; link: null } => ({
  startDate,
  endDate,
  link: null
})

const createFollowed = (
  change: Partial<TNewLink> = {}
): { startDate: string; endDate: string | null; link: TNewLink } => ({
  startDate: '2026-04-01',
  endDate: '2026-04-30',
  link: {
    shiftPattern: ROTATION as unknown as TNewLink['shiftPattern'],
    startDate: '2026-04-01',
    endDate: '2026-04-30',
    cycleStartDay: 1,
    rotationStage: 2,
    daysOff: [3],
    ...change
  }
})

describe('planPeriods', () => {
  const link = {
    shiftPatternId: 'pattern',
    shiftPattern: createFollowed().link.shiftPattern,
    startDate: '2026-03-02',
    endDate: null as string | null,
    cycleStartDay: 1,
    rotationStage: 1,
    daysOff: [3]
  }

  test('Leaves a link that crosses the period in two, the later part on the same days', () => {
    const cut = createCut('2026-03-10', '2026-04-01')

    expect(planPeriods([link], [cut])).toEqual({
      created: [cut],
      removed: [],
      changed: [
        {
          link,
          pieces: [
            {
              startDate: '2026-03-02',
              endDate: '2026-03-09',
              cycleStartDay: 1,
              rotationStage: 1
            },
            // 31 days after the start, in the next month
            {
              startDate: '2026-04-02',
              endDate: null,
              cycleStartDay: 2,
              rotationStage: 2
            }
          ]
        }
      ]
    })
  })

  test('Ends, moves and removes the links by what each one has in the period', () => {
    const before = { ...link, startDate: '2026-01-05', endDate: '2026-03-01' }
    const inside = { ...link, endDate: '2026-03-31' }
    const after = { ...link, startDate: '2026-04-01', endDate: '2026-04-30' }
    const untouched = { ...link, startDate: '2026-05-01' }

    const { removed, changed } = planPeriods(
      [untouched, after, inside, before],
      [createCut('2026-02-10', '2026-04-10')]
    )

    expect(removed).toEqual([inside])
    expect(
      changed.map(({ link, pieces }) => [
        link,
        pieces.map(({ startDate, endDate }) => [startDate, endDate])
      ])
    ).toEqual([
      [before, [['2026-01-05', '2026-02-09']]],
      [after, [['2026-04-11', '2026-04-30']]]
    ])
  })

  test('Keeps the days between two periods with the link they cut', () => {
    const { changed } = planPeriods(
      [link],
      [createCut('2026-05-01', null), createCut('2026-03-02', '2026-03-31')]
    )

    expect(changed).toMatchObject([
      { pieces: [{ startDate: '2026-04-01', endDate: '2026-04-30' }] }
    ])
  })

  test('Changes nothing when a link already gives the period the same days', () => {
    expect(planPeriods([link], [createFollowed()])).toEqual({
      created: [],
      removed: [],
      changed: []
    })
    for (const change of [
      { cycleStartDay: 2 },
      { rotationStage: 1 },
      { daysOff: [5] }
    ]) {
      expect(
        planPeriods([link], [createFollowed(change)]).created
      ).toHaveLength(1)
    }
  })

  test('Creates an open period over a link that ends', () => {
    const ending = { ...link, endDate: '2026-12-31' }
    const dates = { startDate: '2026-03-02', endDate: null }
    const open = {
      ...dates,
      link: createFollowed({ ...dates, rotationStage: 1 }).link
    }

    expect(planPeriods([ending], [open])).toEqual({
      created: [open],
      removed: [ending],
      changed: []
    })
  })
})
