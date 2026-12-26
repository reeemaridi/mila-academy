// Shared attendance session data — used by the Attendance page itself, the
// dashboard home's "Recent Attendance" widget, the coach profiles and each
// student's Attendance tab, so they all show the same numbers.
//
// Attendance is stored in the database (attendance_records, one row per
// student per day) through /api/attendance. It used to be kept in each
// browser's localStorage, which is why a session a coach recorded never
// appeared for the administrator.
import { handleUnauthorized } from '@/lib/auth'

export type Status = 'present' | 'late' | 'absent'

export interface SessionRecord {
  id: string
  date: string
  team_id: string
  team_name: string
  coach: string
  records: Record<string, Status>
  student_names: Record<string, string>
  saved_at: string
}

export interface AttendanceRow {
  student_id: string
  session_date: string
  status: Status
  team_id: string | null
  recorded_by: string
  recorded_at: string
  student_name: string
  academy: string
}

async function json(res: Response) {
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error(await handleUnauthorized())
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`)
  return body
}

/** Raw attendance rows. All filters are optional; the server limits what each role sees. */
export async function fetchAttendance(filter: { from?: string; to?: string; teamId?: string; studentId?: string } = {}): Promise<AttendanceRow[]> {
  const q = new URLSearchParams()
  if (filter.from) q.set('from', filter.from)
  if (filter.to) q.set('to', filter.to)
  if (filter.teamId) q.set('team_id', filter.teamId)
  if (filter.studentId) q.set('student_id', filter.studentId)
  const { data } = await json(await fetch(`/api/attendance${q.size ? `?${q}` : ''}`, { cache: 'no-store' }))
  return data as AttendanceRow[]
}

/** Groups rows into one session per team per day, newest first. */
export function groupSessions(rows: AttendanceRow[], teamName: (id: string) => string): SessionRecord[] {
  const byKey = new Map<string, SessionRecord>()
  for (const r of rows) {
    const team = r.team_id ?? ''
    const key = `${r.session_date}__${team}`
    let s = byKey.get(key)
    if (!s) {
      s = { id: key, date: r.session_date, team_id: team, team_name: team ? teamName(team) : 'No team', coach: r.recorded_by || '—', records: {}, student_names: {}, saved_at: r.recorded_at }
      byKey.set(key, s)
    }
    s.records[r.student_id] = r.status
    s.student_names[r.student_id] = r.student_name
    if (r.recorded_at > s.saved_at) { s.saved_at = r.recorded_at; s.coach = r.recorded_by || s.coach }
  }
  return [...byKey.values()].sort((a, b) => b.date.localeCompare(a.date) || a.team_name.localeCompare(b.team_name))
}

export async function fetchSessions(teamName: (id: string) => string, filter: Parameters<typeof fetchAttendance>[0] = {}): Promise<SessionRecord[]> {
  return groupSessions(await fetchAttendance(filter), teamName)
}

/** Save one team's sheet for one day (replaces what was recorded before). */
export async function saveSession(teamId: string, date: string, records: Record<string, Status>): Promise<void> {
  await json(await fetch('/api/attendance', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ team_id: teamId, date, records }),
  }))
}
