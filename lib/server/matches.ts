import 'server-only'

// Shared by /api/matches and /api/matches/[id].

export const MATCH_COLUMNS =
  'id, team_id, opponent, date, kickoff_time, location, home_away, status, score_us, score_them, lineup, scorers, opp_goal_minutes, notes, live_started_at, created_at'

export const MATCH_FIELDS = [
  'team_id', 'opponent', 'date', 'kickoff_time', 'location', 'home_away', 'status',
  'score_us', 'score_them', 'lineup', 'scorers', 'opp_goal_minutes', 'notes', 'live_started_at',
] as const

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const goals = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99
const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max
const minute = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 200
function isScorer(s: unknown): boolean {
  if (!s || typeof s !== 'object') return false
  const o = s as Record<string, unknown>
  return text(o.id, 64) && text(o.name, 120) && minute(o.minute)
}

/** A message if a value being written is not valid, else null. Only checks the keys present. */
export function matchProblem(v: Record<string, unknown>): string | null {
  if (Object.hasOwn(v, 'team_id') && !(typeof v.team_id === 'string' && UUID.test(v.team_id))) return 'Pick a team'
  if (Object.hasOwn(v, 'opponent') && !(text(v.opponent, 120) && (v.opponent as string).trim())) return 'Enter the opponent'
  if (Object.hasOwn(v, 'date') && !(typeof v.date === 'string' && DAY.test(v.date))) return 'Pick a date'
  if (Object.hasOwn(v, 'kickoff_time') && !(v.kickoff_time === '' || (typeof v.kickoff_time === 'string' && TIME.test(v.kickoff_time)))) return 'Time must look like 15:00'
  if (Object.hasOwn(v, 'location') && !text(v.location, 200)) return 'Location is too long'
  if (Object.hasOwn(v, 'home_away') && v.home_away !== 'home' && v.home_away !== 'away') return 'Home or away?'
  if (Object.hasOwn(v, 'status') && !['upcoming', 'live', 'completed'].includes(v.status as string)) return 'Status must be upcoming, live or completed'
  if (Object.hasOwn(v, 'score_us') && !goals(v.score_us)) return 'Score must be 0 to 99'
  if (Object.hasOwn(v, 'score_them') && !goals(v.score_them)) return 'Score must be 0 to 99'
  if (Object.hasOwn(v, 'lineup') && !(Array.isArray(v.lineup) && v.lineup.length <= 40 && v.lineup.every(x => typeof x === 'string' && x.length <= 64))) return 'Lineup is not valid'
  if (Object.hasOwn(v, 'scorers') && !(Array.isArray(v.scorers) && v.scorers.length <= 99 && v.scorers.every(isScorer))) return 'Scorers are not valid'
  if (Object.hasOwn(v, 'opp_goal_minutes') && !(Array.isArray(v.opp_goal_minutes) && v.opp_goal_minutes.length <= 99 && v.opp_goal_minutes.every(minute))) return 'Opponent goals are not valid'
  if (Object.hasOwn(v, 'notes') && !text(v.notes, 4000)) return 'Notes are too long'
  if (Object.hasOwn(v, 'live_started_at') && v.live_started_at !== null && !(typeof v.live_started_at === 'string' && !Number.isNaN(Date.parse(v.live_started_at)))) return 'Start time is not valid'
  return null
}

/** Keeps the old `result` column in step with the score once a match is over. */
export function withResult(v: Record<string, unknown>, current?: { status: string; score_us: number; score_them: number }): Record<string, unknown> {
  const status = (v.status as string | undefined) ?? current?.status
  if (status !== 'completed') return { ...v, result: null }
  const us = (v.score_us as number | undefined) ?? current?.score_us ?? 0
  const them = (v.score_them as number | undefined) ?? current?.score_them ?? 0
  return { ...v, result: us > them ? 'win' : us < them ? 'loss' : 'draw' }
}
