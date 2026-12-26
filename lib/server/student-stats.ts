import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

// Each student's attendance rate and latest rating, worked out from the
// attendance_records and ratings tables. The student record has no columns for
// these, so the dashboard used to show 0% attendance and no rating for everyone.

export interface StudentStats {
  /** Share of recorded sessions attended (present or late), 0–100. */
  attendance_rate: number
  /** Newest overall rating on the 0–5 star scale (ratings are scored 1–10). */
  overall_rating: number
}

const CHUNK = 200

export async function studentStats(ids: string[]): Promise<Map<string, StudentStats>> {
  const out = new Map<string, StudentStats>()
  if (ids.length === 0) return out
  const db = getSupabaseAdmin()
  const att = new Map<string, { total: number; attended: number }>()
  const latest = new Map<string, { date: string; overall: number }>()

  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK)
    const [a, r] = await Promise.all([
      db.from('attendance_records').select('student_id, status').in('student_id', part).limit(100_000),
      db.from('ratings').select('student_id, session_date, overall').in('student_id', part).limit(100_000),
    ])
    // A failure here must not break the student list: the numbers just stay 0.
    if (a.error) console.error('[student-stats] attendance:', a.error.message)
    if (r.error) console.error('[student-stats] ratings:', r.error.message)
    for (const row of a.data ?? []) {
      const t = att.get(row.student_id) ?? { total: 0, attended: 0 }
      t.total++
      if (row.status !== 'absent') t.attended++
      att.set(row.student_id, t)
    }
    for (const row of r.data ?? []) {
      const prev = latest.get(row.student_id)
      if (!prev || row.session_date > prev.date) latest.set(row.student_id, { date: row.session_date, overall: Number(row.overall) || 0 })
    }
  }

  for (const id of ids) {
    const t = att.get(id)
    const l = latest.get(id)
    out.set(id, {
      attendance_rate: t && t.total > 0 ? Math.round((t.attended / t.total) * 100) : 0,
      overall_rating: l ? Math.round((l.overall / 2) * 10) / 10 : 0,
    })
  }
  return out
}

export async function withStats<T extends { id: string }>(rows: T[]): Promise<(T & StudentStats)[]> {
  const stats = await studentStats(rows.map(r => r.id))
  return rows.map(r => ({ ...r, ...(stats.get(r.id) ?? { attendance_rate: 0, overall_rating: 0 }) }))
}
