import { NextRequest, NextResponse } from 'next/server'
import { getSession, type ApiSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'
import { isUuid } from '@/lib/server/documents'
import { coachTeamIds } from '@/lib/server/coach-scope'

// Attendance, stored per student per day in attendance_records. This used to
// live in each browser's localStorage, so a session a coach recorded was only
// ever visible on that coach's own device and never reached the administrator.

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const STATUSES = new Set(['present', 'late', 'absent'])
const COLUMNS = 'student_id, session_date, status, team_id, recorded_by, recorded_at, students!inner(name, academy)'

/** Whether this coach may record attendance for this team. */
async function coachMayUseTeam(session: ApiSession, teamId: string): Promise<boolean> {
  const ids = await coachTeamIds(session)
  if (ids) return ids.includes(teamId)
  const { data } = await getSupabaseAdmin().from('teams').select('academy').eq('id', teamId).maybeSingle()
  return !!data && session.academies.includes(data.academy as string)
}

// GET /api/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD&team_id=<uuid>&student_id=<uuid>
// Every filter is optional. Admins see everything, coaches their own teams
// (or academies), parents and students only their own record.
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()

  const p = req.nextUrl.searchParams
  const from = p.get('from'), to = p.get('to'), teamId = p.get('team_id'), studentId = p.get('student_id')
  if (from && !DAY.test(from)) return badRequest('from must look like 2027-01-31')
  if (to && !DAY.test(to)) return badRequest('to must look like 2027-01-31')
  if (teamId && !isUuid(teamId)) return badRequest('team_id is not valid')
  if (studentId && !isUuid(studentId)) return badRequest('student_id is not valid')

  let query = getSupabaseAdmin().from('attendance_records').select(COLUMNS)
    .order('session_date', { ascending: false })
    .limit(10_000)
  if (from) query = query.gte('session_date', from)
  if (to) query = query.lte('session_date', to)
  if (teamId) query = query.eq('team_id', teamId)
  if (studentId) query = query.eq('student_id', studentId)

  if (session.role === 'coach') {
    const ids = await coachTeamIds(session)
    query = ids ? query.in('team_id', ids) : query.in('students.academy', session.academies)
  } else if (session.role === 'parent' || session.role === 'student') {
    if (!session.studentId) return NextResponse.json({ data: [] })
    query = query.eq('student_id', session.studentId)
  } else if (session.role !== 'admin') {
    return forbidden()
  }

  const { data, error } = await query
  if (error) return dbError('attendance.list', error)
  const rows = (data ?? []).map(r => {
    const s = r.students as unknown as { name: string; academy: string } | null
    return {
      student_id: r.student_id, session_date: r.session_date, status: r.status, team_id: r.team_id,
      recorded_by: r.recorded_by, recorded_at: r.recorded_at,
      student_name: s?.name ?? '', academy: s?.academy ?? '',
    }
  })
  return NextResponse.json({ data: rows })
}

// PUT { team_id, date, records: { <student_id>: 'present' | 'late' | 'absent' } }
// Saves one team's sheet for one day, replacing whatever was recorded before.
export async function PUT(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  const { team_id: teamId, date, records } = body
  if (!isUuid(teamId)) return badRequest('Pick a team')
  if (typeof date !== 'string' || !DAY.test(date)) return badRequest('Pick a date')
  if (typeof records !== 'object' || records === null || Array.isArray(records)) return badRequest('records is required')

  const entries = Object.entries(records as Record<string, unknown>)
  if (entries.length === 0) return badRequest('There are no students on this sheet')
  if (entries.length > 500) return badRequest('Too many students on one sheet')
  for (const [sid, status] of entries) {
    if (!isUuid(sid)) return badRequest('A student on the sheet is not valid')
    if (typeof status !== 'string' || !STATUSES.has(status)) return badRequest('Status must be present, late or absent')
  }

  if (session.role === 'coach' && !(await coachMayUseTeam(session, teamId))) return forbidden()

  const db = getSupabaseAdmin()
  // Every student on the sheet must really be on that team.
  const ids = entries.map(([sid]) => sid)
  const { data: onTeam, error: teamError } = await db.from('students').select('id').eq('team_id', teamId).in('id', ids)
  if (teamError) return dbError('attendance.check-team', teamError)
  if ((onTeam ?? []).length !== ids.length) return badRequest('Some students on the sheet are not on this team any more. Reload the page and try again.')

  // Drop rows for this team and day of students no longer on the sheet.
  const { error: clearError } = await db.from('attendance_records').delete()
    .eq('team_id', teamId).eq('session_date', date).not('student_id', 'in', `(${ids.join(',')})`)
  if (clearError) return dbError('attendance.clear', clearError)

  const now = new Date().toISOString()
  const rows = entries.map(([sid, status]) => ({
    student_id: sid, session_date: date, status, team_id: teamId,
    recorded_by: session.user.name || session.user.email, recorded_at: now,
  }))
  const { error } = await db.from('attendance_records').upsert(rows, { onConflict: 'student_id,session_date' })
  if (error) return dbError('attendance.save', error)
  return NextResponse.json({ ok: true, saved: rows.length })
}
