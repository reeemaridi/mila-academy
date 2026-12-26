import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'
import { isUuid } from '@/lib/server/documents'
import { coachTeamIds } from '@/lib/server/coach-scope'
import { mayWriteStudents } from '@/lib/server/student-scope'

// Player ratings, one row per student per rated session. These used to be kept
// in each browser's localStorage, so ratings a coach entered never reached the
// administrator.

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const SCORES = ['technique', 'fitness', 'attitude', 'teamwork'] as const
const COLUMNS = 'id, student_id, session_date, technique, fitness, attitude, teamwork, overall, notes, recorded_by, created_at, students!inner(team_id, academy)'

// GET /api/ratings?student_id=<uuid>  (optional) → newest first
// Admins see every rating, coaches their own teams', parents and students their own.
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()

  const studentId = req.nextUrl.searchParams.get('student_id')
  if (studentId && !isUuid(studentId)) return badRequest('student_id is not valid')

  let query = getSupabaseAdmin().from('ratings').select(COLUMNS)
    .order('session_date', { ascending: false }).order('created_at', { ascending: false })
    .limit(20_000)
  if (studentId) query = query.eq('student_id', studentId)

  if (session.role === 'coach') {
    const ids = await coachTeamIds(session)
    query = query.in('students.team_id', ids)
  } else if (session.role === 'parent' || session.role === 'student') {
    if (!session.studentId) return NextResponse.json({ data: [] })
    query = query.eq('student_id', session.studentId)
  } else if (session.role !== 'admin') {
    return forbidden()
  }

  const { data, error } = await query
  if (error) return dbError('ratings.list', error)
  // Rating notes are for staff: a session note is saved on every player rated
  // that day, so it could describe someone else's child. Families get the scores.
  const family = session.role === 'parent' || session.role === 'student'
  const rows = (data ?? []).map(r => {
    const { students: _s, notes, ...row } = r as Record<string, unknown>
    return family ? { ...row, notes: '' } : { ...row, notes }
  })
  return NextResponse.json({ data: rows })
}

// POST { date, notes?, entries: [{ student_id, technique, fitness, attitude, teamwork, notes? }] }
// Saves one rated session for one or more students. Scores are whole numbers 1–10;
// the overall is their average, worked out here.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  const { date, entries } = body
  if (typeof date !== 'string' || !DAY.test(date)) return badRequest('Pick a date')
  if (!Array.isArray(entries) || entries.length === 0) return badRequest('There is no one to rate')
  if (entries.length > 500) return badRequest('Too many students at once')
  const sharedNotes = typeof body.notes === 'string' ? body.notes.trim() : ''

  const rows: Record<string, unknown>[] = []
  for (const e of entries as Record<string, unknown>[]) {
    if (!e || !isUuid(e.student_id)) return badRequest('A student is not valid')
    const scores: Record<string, number> = {}
    for (const k of SCORES) {
      const v = e[k]
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10) return badRequest(`${k} must be a whole number from 1 to 10`)
      scores[k] = v
    }
    const notes = typeof e.notes === 'string' ? e.notes.trim() : sharedNotes
    if (notes.length > 1000) return badRequest('Notes are too long (1000 characters)')
    rows.push({
      student_id: e.student_id, session_date: date, ...scores,
      overall: Math.round(((scores.technique + scores.fitness + scores.attitude + scores.teamwork) / 4) * 10) / 10,
      notes, recorded_by: session.user.name || session.user.email,
    })
  }

  if (!(await mayWriteStudents(session, rows.map(r => r.student_id as string)))) return forbidden()

  const { data, error } = await getSupabaseAdmin().from('ratings').insert(rows)
    .select('id, student_id, session_date, technique, fitness, attitude, teamwork, overall, notes, recorded_by, created_at')
  if (error) return dbError('ratings.create', error)
  return NextResponse.json({ data }, { status: 201 })
}
