// Shared match data — used by the Matches page itself and by the dashboard
// home's "Upcoming Matches" widget, so both show the same real numbers.
//
// Matches are stored in the database through /api/matches. They used to be
// kept in each browser's localStorage, so a match a coach scheduled or scored
// never reached the administrator.
import { handleUnauthorized } from '@/lib/auth'

export interface Scorer { id: string; name: string; minute: number }

export interface MatchRecord {
  id: string
  team_id: string
  team_name: string
  opponent: string
  date: string
  time: string
  location: string
  home_away: 'home' | 'away'
  status: 'upcoming' | 'live' | 'completed'
  score_us: number
  score_them: number
  lineup: string[]
  scorers: Scorer[]
  opp_goal_minutes: number[]
  coach_notes: string
  live_started_at: string
  created_at: string
}

/** A match as the database stores it. */
interface MatchRow {
  id: string
  team_id: string | null
  opponent: string
  date: string
  kickoff_time: string
  location: string | null
  home_away: 'home' | 'away'
  status: MatchRecord['status']
  score_us: number
  score_them: number
  lineup: string[] | null
  scorers: Scorer[] | null
  opp_goal_minutes: number[] | null
  notes: string | null
  live_started_at: string | null
  created_at: string
}

function fromRow(r: MatchRow, teamName: (id: string) => string): MatchRecord {
  return {
    id: r.id, team_id: r.team_id ?? '', team_name: r.team_id ? teamName(r.team_id) : '—',
    opponent: r.opponent, date: r.date, time: r.kickoff_time ?? '', location: r.location ?? '',
    home_away: r.home_away ?? 'home', status: r.status,
    score_us: r.score_us ?? 0, score_them: r.score_them ?? 0,
    lineup: r.lineup ?? [], scorers: r.scorers ?? [], opp_goal_minutes: r.opp_goal_minutes ?? [],
    coach_notes: r.notes ?? '', live_started_at: r.live_started_at ?? '', created_at: r.created_at,
  }
}

/** The fields of a MatchRecord that can be saved, in the database's names. */
function toRow(m: Partial<MatchRecord>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (m.team_id !== undefined) out.team_id = m.team_id
  if (m.opponent !== undefined) out.opponent = m.opponent
  if (m.date !== undefined) out.date = m.date
  if (m.time !== undefined) out.kickoff_time = m.time
  if (m.location !== undefined) out.location = m.location
  if (m.home_away !== undefined) out.home_away = m.home_away
  if (m.status !== undefined) out.status = m.status
  if (m.score_us !== undefined) out.score_us = m.score_us
  if (m.score_them !== undefined) out.score_them = m.score_them
  if (m.lineup !== undefined) out.lineup = m.lineup
  if (m.scorers !== undefined) out.scorers = m.scorers
  if (m.opp_goal_minutes !== undefined) out.opp_goal_minutes = m.opp_goal_minutes
  if (m.coach_notes !== undefined) out.notes = m.coach_notes
  if (m.live_started_at !== undefined) out.live_started_at = m.live_started_at || null
  return out
}

async function json(res: Response) {
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error(await handleUnauthorized())
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`)
  return body
}

/** Every match this account may see, newest first. */
export async function fetchMatches(teamName: (id: string) => string): Promise<MatchRecord[]> {
  const { data } = await json(await fetch('/api/matches', { cache: 'no-store' }))
  return (data as MatchRow[]).map(r => fromRow(r, teamName))
}

export async function createMatch(m: Pick<MatchRecord, 'team_id' | 'opponent' | 'date' | 'time' | 'location' | 'home_away'>, teamName: (id: string) => string): Promise<MatchRecord> {
  const { data } = await json(await fetch('/api/matches', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toRow(m)),
  }))
  return fromRow(data as MatchRow, teamName)
}

/** Saves the fields of `next` that differ from `prev`. */
export async function saveMatch(prev: MatchRecord, next: MatchRecord, teamName: (id: string) => string): Promise<MatchRecord> {
  const a = toRow(prev), b = toRow(next)
  const patch: Record<string, unknown> = {}
  for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) patch[k] = b[k]
  if (Object.keys(patch).length === 0) return next
  const { data } = await json(await fetch(`/api/matches/${next.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
  }))
  return fromRow(data as MatchRow, teamName)
}

export async function deleteMatch(id: string): Promise<void> {
  await json(await fetch(`/api/matches/${id}`, { method: 'DELETE' }))
}
