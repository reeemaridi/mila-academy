import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { pick, readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'
import { coachTeamIds } from '@/lib/server/coach-scope'
import { mayUseTeam } from '@/lib/server/student-scope'
import { MATCH_COLUMNS, MATCH_FIELDS, matchProblem, withResult } from '@/lib/server/matches'

// Matches: scheduled games, the live score and results. These used to be kept
// in each browser's localStorage, so a match a coach scheduled or scored never
// reached the administrator.

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

// GET → every match this account may see, newest first. Admins: all. Coaches:
// their teams (or academies). Parents and students: their own team's matches.
export async function GET() {
  const session = await getSession()
  if (!session) return unauthorized()

  const db = getSupabaseAdmin()
  let query = db.from('matches').select(`${MATCH_COLUMNS}, teams!inner(academy)`)
    .order('date', { ascending: false }).limit(5_000)

  if (session.role === 'coach') {
    const ids = await coachTeamIds(session)
    query = query.in('team_id', ids)
  } else if (session.role === 'parent' || session.role === 'student') {
    if (!session.studentId) return NextResponse.json({ data: [] })
    const { data: s } = await db.from('students').select('team_id').eq('id', session.studentId).maybeSingle()
    if (!s?.team_id) return NextResponse.json({ data: [] })
    query = query.eq('team_id', s.team_id)
  } else if (session.role !== 'admin') {
    return forbidden()
  }

  const { data, error } = await query
  if (error) return dbError('matches.list', error)
  // A match's notes are the coach's own; families get the score, scorers and lineup only.
  const family = session.role === 'parent' || session.role === 'student'
  const rows = (data ?? []).map(r => {
    const { teams: _t, notes, ...row } = r as Record<string, unknown>
    return family ? { ...row, notes: '' } : { ...row, notes }
  })
  return NextResponse.json({ data: rows })
}

// POST { team_id, opponent, date, kickoff_time?, location?, home_away? }
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  for (const k of ['team_id', 'opponent', 'date'] as const) {
    if (!Object.hasOwn(body, k)) return badRequest(k === 'team_id' ? 'Pick a team' : k === 'date' ? 'Pick a date' : 'Enter the opponent')
  }
  const values = pick(body, MATCH_FIELDS)
  const problem = matchProblem(values)
  if (problem) return badRequest(problem)
  values.opponent = (values.opponent as string).trim()
  if (typeof values.location === 'string') values.location = values.location.trim()
  if (!(await mayUseTeam(session, values.team_id as string))) return forbidden()

  const { data, error } = await getSupabaseAdmin().from('matches')
    .insert({ status: 'upcoming', ...withResult(values), created_by: session.user.name || session.user.email })
    .select(MATCH_COLUMNS).single()
  if (error) return dbError('matches.create', error)
  return NextResponse.json({ data }, { status: 201 })
}
