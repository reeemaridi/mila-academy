import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { pick, readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'
import { coachTeamIds, coachProfileId } from '@/lib/server/coach-scope'
import { mayUseTeam } from '@/lib/server/student-scope'
import { TRAINING_COLUMNS, TRAINING_FIELDS, trainingProblem, shapeTraining, isDay, addDays } from '@/lib/server/training'

// The training schedule. Admins see and plan every team's sessions, coaches
// their own teams', and parents and students see their own team's schedule.

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const MAX_RANGE_DAYS = 120
const MAX_REPEAT_WEEKS = 26

// GET /api/training?from=YYYY-MM-DD&to=YYYY-MM-DD → sessions in that range, by date and time
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()

  const from = req.nextUrl.searchParams.get('from')
  const to = req.nextUrl.searchParams.get('to')
  if (!isDay(from) || !isDay(to) || to < from) return badRequest('from and to must be dates like 2027-01-31')
  if (to > addDays(from, MAX_RANGE_DAYS)) return badRequest(`Ask for at most ${MAX_RANGE_DAYS} days at a time`)

  const db = getSupabaseAdmin()
  let query = db.from('training_sessions').select(TRAINING_COLUMNS)
    .gte('date', from).lte('date', to)
    .order('date').order('start_time').limit(5_000)

  if (session.role === 'coach') {
    query = query.in('team_id', await coachTeamIds(session))
  } else if (session.role === 'parent' || session.role === 'student') {
    if (!session.studentId) return NextResponse.json({ data: [] })
    const { data: s } = await db.from('students').select('team_id').eq('id', session.studentId).maybeSingle()
    if (!s?.team_id) return NextResponse.json({ data: [] })
    query = query.eq('team_id', s.team_id)
  } else if (session.role !== 'admin') {
    return forbidden()
  }

  const { data, error } = await query
  if (error) return dbError('training.list', error)
  const family = session.role === 'parent' || session.role === 'student'
  // Session notes are for staff, like match notes.
  const rows = (data ?? []).map(r => {
    const row = shapeTraining(r as Record<string, unknown>)
    return family ? { ...row, notes: '', created_by: '' } : row
  })
  return NextResponse.json({ data: rows })
}

// POST { team_id, coach_id?, date, start_time, end_time, location?, notes?, repeat_weeks? }
// repeat_weeks: 1 (default) for a single session, up to 26 for the same slot every week.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  for (const k of ['team_id', 'date', 'start_time', 'end_time'] as const) {
    if (!Object.hasOwn(body, k)) return badRequest(k === 'team_id' ? 'Pick a team' : k === 'date' ? 'Pick a date' : 'Enter the start and end time')
  }
  const values = pick(body, TRAINING_FIELDS)
  delete values.cancelled
  const problem = trainingProblem(values)
  if (problem) return badRequest(problem)
  if (!(await mayUseTeam(session, values.team_id as string))) return forbidden()

  const weeks = body.repeat_weeks === undefined ? 1 : Number(body.repeat_weeks)
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_REPEAT_WEEKS) return badRequest(`Repeat for 1 to ${MAX_REPEAT_WEEKS} weeks`)

  const db = getSupabaseAdmin()
  if (session.role === 'coach') {
    // A coach plans their own sessions.
    values.coach_id = await coachProfileId(session)
  } else if (!values.coach_id) {
    // Default to the team's head coach.
    const { data: team } = await db.from('teams').select('coach_id').eq('id', values.team_id as string).maybeSingle()
    values.coach_id = team?.coach_id ?? null
  }
  if (typeof values.location === 'string') values.location = values.location.trim()
  if (typeof values.notes === 'string') values.notes = values.notes.trim()

  const seriesId = weeks > 1 ? crypto.randomUUID() : null
  const rows = Array.from({ length: weeks }, (_, i) => ({
    ...values,
    date: addDays(values.date as string, i * 7),
    series_id: seriesId,
    created_by: session.user.name || session.user.email,
  }))
  const { data, error } = await db.from('training_sessions').insert(rows).select(TRAINING_COLUMNS)
  if (error) return dbError('training.create', error)
  return NextResponse.json({ data: (data ?? []).map(r => shapeTraining(r as Record<string, unknown>)) }, { status: 201 })
}
