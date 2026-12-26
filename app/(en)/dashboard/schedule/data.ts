// Training schedule: types and helpers shared by the Schedule page and the
// dashboard's "Training now" card. Data comes from /api/training.

export interface TrainingSession {
  id: string
  series_id: string | null
  team_id: string
  coach_id: string | null
  date: string        // YYYY-MM-DD
  start_time: string  // HH:MM, Lebanon time
  end_time: string
  location: string
  notes: string
  cancelled: boolean
  created_by: string
  team_name: string
  academy: 'MFA' | 'MBA' | null
  coach_name: string
}

export async function fetchTraining(from: string, to: string): Promise<TrainingSession[]> {
  const res = await fetch(`/api/training?from=${from}&to=${to}`, { cache: 'no-store' })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not load the schedule')
  return (await res.json()).data as TrainingSession[]
}

/** Today's date and the time right now in Lebanon, whatever the device's own clock zone. */
export function beirutNow(): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Beirut', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map(p => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

export const startOfWeek = (day: string) => addDays(day, -weekdayIndex(day))
export const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`

export function formatDay(day: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts })
}

export type SessionState = 'now' | 'upcoming' | 'done' | 'cancelled'

export function sessionState(s: TrainingSession, now = beirutNow()): SessionState {
  if (s.cancelled) return 'cancelled'
  if (s.date < now.date || (s.date === now.date && s.end_time <= now.time)) return 'done'
  if (s.date === now.date && s.start_time <= now.time) return 'now'
  return 'upcoming'
}

export const ACADEMY_COLOR: Record<string, string> = { MFA: '#16a34a', MBA: '#f97316' }
