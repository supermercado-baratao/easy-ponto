import { mkdirSync, writeFileSync } from 'node:fs'

import * as xlsx from 'xlsx'

import { read } from './company-data.mjs'

const START = '2026-10-01'
const END = '2026-12-27'
// The printed schedule is the one of most of the period, before the change of 12/14
const SCHEDULE_END = '2026-12-13'
// What the review leaves to treat by hand (guias/tutorial.md names each one)
const OPEN_FROM = '2026-12-14'
const OPEN_PUNCHES = 5
const OPEN_ABSENCES = 3
const OUTPUT = new URL(
  '../../../.ux-review/pontofinal-exemplo.xls',
  import.meta.url
)
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const COLUMNS = [
  'Data',
  'Ent. 1',
  'Saí. 1',
  'Ent. 2',
  'Saí. 2',
  'Carga',
  'Normais',
  'Faltas',
  'Ex60%',
  'Ent. 3',
  'Saí. 3',
  'Ex100%',
  'DSR',
  'DSR.Deb',
  'Ajuste',
  'Adian.',
  'Atras.',
  'JustPa.',
  'Ex Fo1'
]
const PAIRS = [
  [1, 2],
  [3, 4],
  [9, 10]
]
const CODES = {
  Compensação: 'FOLGA',
  Férias: 'FERIAS',
  Abono: 'ABONO',
  'Atestado médico': 'ATESMED',
  'Declaração de comparecimento': 'ATESCOM',
  'Falta Justificada': 'FALTAJU'
}

const emptyCells = (length) => Array.from({ length }, () => null)
const addDays = (date, days) =>
  new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10)
const daysBetween = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 864e5)
const weekdayOf = (date) => new Date(date).getUTCDay()
const toBr = (date, short = false) => {
  const [y, m, d] = date.split('-', 3)
  return `${d}/${m}/${short ? y.slice(2) : y}`
}
const toMinutes = (datetime) =>
  Number(datetime.slice(11, 13)) * 60 + Number(datetime.slice(14, 16))
const toText = (minutes) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
// Secullum writes the times as formatted Excel numbers
const time = (minutes) => ({
  t: 'n',
  v: minutes / 1440,
  z: minutes >= 1440 ? '[h]:mm' : 'h:mm'
})
const formatCpf = (cpf) =>
  cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
const formatCnpj = (cnpj) =>
  cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')

const [company] = read('companies')
const types = new Map(
  read('justification_types').map(({ id, name }) => [id, name])
)
const versions = new Map(
  read('shift_pattern_versions').map((version) => [
    version.shift_pattern_id,
    version
  ])
)
const versionDays = Map.groupBy(
  read('shift_pattern_version_days'),
  (day) => day.version_id
)
const assignments = Map.groupBy(read('shift_assignments'), (row) => row.user_id)
const adjustments = new Map(
  read('shift_adjustments').map((row) => [`${row.user_id} ${row.date}`, row])
)
const punches = Map.groupBy(
  read('punch_records').filter(
    ({ datetime }) =>
      datetime.slice(0, 10) >= START && datetime.slice(0, 10) <= END
  ),
  (row) => row.user_id
)
const justifications = Map.groupBy(
  read('justifications').filter(
    ({ start_date, end_date }) => daysBetween(start_date, end_date) < 60
  ),
  (row) => row.user_id
)
const holidays = new Set(
  read('holidays')
    .filter(({ date }) => date)
    .flatMap(({ date, recurrence }) => [
      recurrence === 'yearly' ? `2026${date.slice(4)}` : date
    ])
)

const toPairs = (day) =>
  [
    [day?.entry_1, day?.exit_1],
    [day?.entry_2, day?.exit_2],
    [day?.entry_3, day?.exit_3]
  ].filter(([entry, exit]) => entry != null && exit != null)

const getPairs = (userId, date) => {
  const assignment = assignments
    .get(userId)
    ?.find(
      (row) => row.start_date <= date && (!row.end_date || row.end_date >= date)
    )
  if (!assignment || assignment.days_off.includes(weekdayOf(date))) return []
  const version = versions.get(assignment.shift_pattern_id)
  const cycleDay =
    ((daysBetween(assignment.start_date, date) +
      assignment.cycle_start_day -
      1) %
      version.cycle_length) +
    1
  return toPairs(
    versionDays.get(version.id)?.find((day) => day.cycle_day === cycleDay)
  )
}

const users = read('users')
  .filter(({ id, cpf }) => cpf && punches.has(id))
  .toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
// One included punch per employee, on the latest days, stays out of the report
const openPunches = new Set()
const openUsers = new Set()
const latestPunches = users
  .flatMap(({ id }) => punches.get(id))
  .toSorted((a, b) => b.datetime.localeCompare(a.datetime))
for (const punch of latestPunches) {
  if (openPunches.size === OPEN_PUNCHES) break
  if (
    punch.origin !== 'included' ||
    punch.disregarded_at ||
    openUsers.has(punch.user_id) ||
    punch.datetime.slice(0, 10) < OPEN_FROM
  )
    continue
  openPunches.add(punch.id)
  openUsers.add(punch.user_id)
}
for (const [userId, list] of punches)
  punches.set(
    userId,
    list.filter(({ id }) => !openPunches.has(id))
  )

const isAbsence = (userId, date) => {
  const adjustment = adjustments.get(`${userId} ${date}`)
  const off = adjustment
    ? adjustment.kind === 'off'
    : getPairs(userId, date).length === 0
  return (
    !off &&
    !holidays.has(date) &&
    punches.get(userId).every(({ datetime }) => !datetime.startsWith(date)) &&
    !justifications
      .get(userId)
      ?.some((item) => item.start_date <= date && item.end_date >= date)
  )
}
const absences = []
for (const { id } of users)
  for (let date = START; date <= END; date = addDays(date, 1))
    if (isAbsence(id, date)) absences.push(`${id} ${date}`)
const openAbsences = new Set(
  absences
    .toSorted((a, b) => b.slice(-10).localeCompare(a.slice(-10)))
    .slice(0, OPEN_ABSENCES)
)
const toWeek = (end) =>
  Array.from({ length: 7 }, (_, index) => addDays(end, index - 6))
const rows = [['CARTÃO PONTO'], [`De: ${toBr(START)} até ${toBr(END)}`]]

for (const user of users) {
  const isScheduled = toWeek(SCHEDULE_END).some(
    (date) => getPairs(user.id, date).length > 0
  )
  const week = toWeek(isScheduled ? SCHEDULE_END : END)
  const schedule = week.map((date) => {
    const pairs = getPairs(user.id, date)
    const label = WEEKDAYS[weekdayOf(date)].toUpperCase()
    return [
      label,
      ...(pairs.length > 0
        ? pairs.flat().map((minutes) => time(minutes))
        : Array.from({ length: 6 }, () => 'Folga'))
    ]
  })
  const header = [
    ['CNPJ', formatCnpj(company.cpf_cnpj)],
    ['Inscrição', company.registration],
    [],
    ['Nome', user.name],
    ['Nº Folha', user.payroll_number, null, 'CPF', formatCpf(user.cpf)],
    [
      'CTPS',
      null,
      null,
      'Admissão',
      user.admission_date && toBr(user.admission_date.slice(0, 10))
    ],
    ['Função', user.position]
  ]
  rows.push(
    [...emptyCells(6), 'Horário de Trabalho'],
    [
      'Empresa',
      company.name,
      ...emptyCells(5),
      'Ent1',
      'Sai1',
      'Ent2',
      'Sai2',
      'Ent3',
      'Sai3'
    ],
    ...header.map((cells, index) => [
      ...cells,
      ...emptyCells(6 - cells.length),
      ...schedule[index]
    ]),
    ['Departamento', user.department],
    [],
    [],
    COLUMNS
  )

  const byDay = Map.groupBy(punches.get(user.id), ({ datetime }) =>
    datetime.slice(0, 10)
  )
  const totals = { load: 0, worked: 0, missed: 0 }
  const days = []
  const occurrences = []
  for (let date = START; date <= END; date = addDays(date, 1)) {
    const row = emptyCells(COLUMNS.length)
    const holiday = holidays.has(date)
    row[0] = `${toBr(date, true)} - ${holiday ? 'feri' : WEEKDAYS[weekdayOf(date)]}`
    const pairs = getPairs(user.id, date)
    const all = (byDay.get(date) ?? []).toSorted((a, b) =>
      a.datetime.localeCompare(b.datetime)
    )
    const valid = all.filter(({ disregarded_at }) => !disregarded_at)
    const marks = [
      ...all
        .filter(({ origin }) => origin === 'included')
        .map((punch) => [punch.datetime, 'I', punch.reason]),
      ...all
        .filter(
          ({ origin, disregarded_at }) => origin === 'device' && disregarded_at
        )
        .map((punch) => [punch.datetime, 'D', punch.disregard_reason])
    ].toSorted(([a], [b]) => a.localeCompare(b))
    for (const [index, [datetime, kind, reason]] of marks.entries())
      occurrences.push([
        index === 0 ? toBr(date) : null,
        toText(toMinutes(datetime)),
        kind,
        reason
      ])

    const justification = justifications
      .get(user.id)
      ?.find((item) => item.start_date <= date && item.end_date >= date)
    const code = justification && CODES[types.get(justification.type_id)]
    const load = holiday
      ? 0
      : pairs.reduce((sum, [entry, exit]) => sum + exit - entry, 0)
    if (load > 0) row[5] = time(load)
    totals.load += load

    if (valid.length > 6) throw new Error('A day has more than 3 pairs')
    const cells = valid.map((punch) =>
      punch.origin === 'included'
        ? `${toText(toMinutes(punch.datetime))}*`
        : time(toMinutes(punch.datetime))
    )
    let slots = PAIRS
    if (code && valid.length > 0 && justification.start_time !== null) {
      // The justification of a shift takes the pair it covers
      const covered = pairs.findIndex(
        ([entry, exit]) =>
          Math.min(exit, justification.end_time) -
            Math.max(entry, justification.start_time) >
          (exit - entry) / 2
      )
      if (covered !== -1 && cells.length <= 2) {
        const [entry, exit] = PAIRS[covered]
        row[entry] = code
        row[exit] = code
        slots = PAIRS.filter((_, index) => index !== covered)
      }
    }
    if (valid.length > 0) {
      const columns = slots.flat()
      for (const [index, cell] of cells.entries()) row[columns[index]] = cell
      let worked = 0
      for (let index = 1; index < valid.length; index += 2)
        worked +=
          toMinutes(valid[index].datetime) -
          toMinutes(valid[index - 1].datetime)
      if (worked > 0) row[6] = time(worked)
      totals.worked += worked
    } else {
      const adjustment = adjustments.get(`${user.id} ${date}`)
      const off = adjustment ? adjustment.kind === 'off' : pairs.length === 0
      const missed = openAbsences.has(`${user.id} ${date}`) ? 'Falta' : 'ABONO'
      const unjustified = off ? 'Folga' : missed
      const text = holiday ? 'Feriado' : (code ?? unjustified)
      for (const column of PAIRS.flat()) row[column] = text
      if (text === 'Falta' && load > 0) {
        row[7] = time(load)
        totals.missed += load
      }
    }
    days.push(row)
  }
  const totalRow = emptyCells(COLUMNS.length)
  totalRow[5] = time(totals.load)
  totalRow[6] = time(totals.worked)
  totalRow[7] = time(totals.missed)
  rows.push(totalRow, ...days, [], ['Justificativas de alterações'])
  if (occurrences.length > 0)
    rows.push(['DATA', 'HORA', 'OCORRÊNCIA', 'MOTIVO'], ...occurrences)
  rows.push(
    ['Reconheço a exatidão destas anotações.'],
    [],
    ['_'.repeat(43)],
    [user.name],
    ['RH'],
    [],
    [],
    []
  )
}

const workbook = xlsx.utils.book_new()
xlsx.utils.book_append_sheet(
  workbook,
  xlsx.utils.aoa_to_sheet(rows),
  'Cartão Ponto'
)
// Secullum also writes an .xlsx with the .xls extension
mkdirSync(new URL('.', OUTPUT), { recursive: true })
writeFileSync(
  OUTPUT,
  xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true })
)
console.log(`${users.length} employees in ${OUTPUT.pathname}`)
