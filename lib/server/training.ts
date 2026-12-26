import 'server-only'

// Shared by /api/training and /api/training/[id].

export const TRAINING_COLUMNS =
  'id, series_id, team_id, coach_id, date, start_time, end_time, location, notes, cancelled, created_by, created_at, teams(name, academy), coaches(name, session_name)'

export const TRAINING_FIELDS = ['team_id', 'coach_id', 'date', 'start_time', 'end_time', 'location', 'notes', 'cancelled'] as const

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v)
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** A message if a value being written is not valid, else null. Only checks the keys present. */
export function trainingProblem(v: Record<string, unknown>): string | null {
  if (Object.hasOwn(v, 'team_id') && !isUuid(v.team_id)) return 'Pick a team'
  if (Object.hasOwn(v, 'coach_id') && !(v.coach_id === null || isUuid(v.coach_id))) return 'Pick a coach'
  if (Object.hasOwn(v, 'date') && !isDay(v.date)) return 'Pick a date'
  if (Object.hasOwn(v, 'start_time') && !(typeof v.start_time === 'string' && TIME.test(v.start_time))) return 'Start time must look like 17:00'
  if (Object.hasOwn(v, 'end_time') && !(typeof v.end_time === 'string' && TIME.test(v.end_time))) return 'End time must look like 18:30'
  if (Object.hasOwn(v, 'location') && !(typeof v.location === 'string' && v.location.length <= 200)) return 'Location is too long'
  if (Object.hasOwn(v, 'notes') && !(typeof v.notes === 'string' && v.notes.length <= 1000)) return 'Notes are too long'
  if (Object.hasOwn(v, 'cancelled') && typeof v.cancelled !== 'boolean') return 'Cancelled must be true or false'
  if (typeof v.start_time === 'string' && typeof v.end_time === 'string' && v.end_time <= v.start_time) return 'The session must end after it starts'
  return null
}

/** Flatten the joined team and coach into plain fields for the client. */
export function shapeTraining(r: Record<string, unknown>) {
  const { teams, coaches, ...row } = r as Record<string, unknown> & {
    teams?: { name: string; academy: string } | null
    coaches?: { name: string; session_name: string } | null
  }
  return {
    ...row,
    team_name: teams?.name ?? 'Team',
    academy: teams?.academy ?? null,
    coach_name: coaches ? (coaches.session_name || coaches.name) : '',
  }
}

/** Add whole days to a YYYY-MM-DD date (calendar arithmetic, no time zones). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}
