// Player ratings from the database (/api/ratings). Used by the Ratings page,
// each student's Ratings tab, the dashboard home and the reports, so they all
// show the same numbers. Ratings used to be kept in each browser's
// localStorage, so a coach's ratings never reached the administrator.
import { handleUnauthorized } from '@/lib/auth'
import type { RatingEntry } from '../students/data'

export interface RatingRow {
  id: string
  student_id: string
  session_date: string
  technique: number
  fitness: number
  attitude: number
  teamwork: number
  overall: number
  notes: string
  recorded_by: string
  created_at: string
}

export interface Scores { technique: number; fitness: number; attitude: number; teamwork: number }

async function json(res: Response) {
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error(await handleUnauthorized())
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`)
  return body
}

/** The shape the screens already use. */
export function toEntry(r: RatingRow): RatingEntry {
  return {
    id: r.id, date: r.session_date, coach: r.recorded_by || '—',
    technique: r.technique, fitness: r.fitness, attitude: r.attitude, teamwork: r.teamwork,
    overall: Number(r.overall) || 0, notes: r.notes ?? '',
  }
}

/** Every rating this account may see (or one student's), newest first. */
export async function fetchRatings(studentId?: string): Promise<RatingEntryWithStudent[]> {
  const { data } = await json(await fetch(`/api/ratings${studentId ? `?student_id=${studentId}` : ''}`, { cache: 'no-store' }))
  return (data as RatingRow[]).map(r => ({ ...toEntry(r), student_id: r.student_id }))
}

export type RatingEntryWithStudent = RatingEntry & { student_id: string }

/** Save one rated session for one or more students. */
export async function saveRatings(date: string, entries: Array<Scores & { student_id: string; notes?: string }>, notes = ''): Promise<void> {
  await json(await fetch('/api/ratings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date, notes, entries }),
  }))
}

/** Each student's newest rating (the list from fetchRatings is already newest first). */
export function latestByStudent(list: RatingEntryWithStudent[]): Map<string, RatingEntryWithStudent> {
  const out = new Map<string, RatingEntryWithStudent>()
  for (const r of list) if (!out.has(r.student_id)) out.set(r.student_id, r)
  return out
}

/** Overall on a 1–10 scale → the 0–5 stars the student cards and home page show. */
export function toStars(overall10: number): number {
  return Math.round((overall10 / 2) * 10) / 10
}
