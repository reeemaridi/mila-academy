'use client'

// Dashboard card: who is training which team right now, and what is still
// coming up today. Refreshes every minute.

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { IconCalendarEvent, IconChevronRight } from '@tabler/icons-react'
import type { AcademyFilter } from '@/lib/auth'
import { fetchTraining, beirutNow, sessionState, ACADEMY_COLOR, type TrainingSession } from './data'

export default function TrainingToday({ academy }: { academy: AcademyFilter }) {
  const [sessions, setSessions] = useState<TrainingSession[] | null>(null)
  const [now, setNow] = useState(() => beirutNow())

  useEffect(() => {
    let cancelled = false
    const load = () => {
      const n = beirutNow()
      setNow(n)
      fetchTraining(n.date, n.date)
        .then(list => { if (!cancelled) setSessions(list) })
        .catch(() => { if (!cancelled) setSessions([]) })
    }
    load()
    const t = setInterval(load, 60_000)
    return () => { cancelled = true; clearInterval(t) }
  }, [])

  const { live, later } = useMemo(() => {
    const list = (sessions ?? []).filter(s => academy === 'Both' || !s.academy || s.academy === academy)
    return {
      live: list.filter(s => sessionState(s, now) === 'now'),
      later: list.filter(s => sessionState(s, now) === 'upcoming'),
    }
  }, [sessions, academy, now])

  return (
    <div style={{
      backgroundColor: 'var(--bg-card)', border: '0.5px solid var(--border)', borderRadius: 12,
      padding: '18px 22px', marginTop: 20,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)', fontSize: 15, fontWeight: 700, margin: 0 }}>
          <IconCalendarEvent size={18} stroke={1.8} style={{ color: '#f5c518' }} /> Training today
        </h2>
        <Link href="/dashboard/schedule" style={{ display: 'flex', alignItems: 'center', gap: 2, color: '#f5c518', fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>
          Full schedule <IconChevronRight size={14} />
        </Link>
      </div>

      {sessions === null ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>Loading…</p>
      ) : live.length === 0 && later.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>No more training today.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {live.map(s => (
            <div key={s.id} style={{
              display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              padding: '10px 12px', borderRadius: 10, backgroundColor: 'rgba(22,163,74,0.1)', border: '1px solid rgba(22,163,74,0.35)',
            }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#16a34a', flexShrink: 0, boxShadow: '0 0 0 3px rgba(22,163,74,0.25)' }} />
              <span style={{ color: 'var(--text-primary)', fontSize: 14, flex: 1, minWidth: 200 }}>
                <strong>{s.coach_name || 'A coach'}</strong> is training <strong>{s.team_name}</strong> now
                {s.location ? <span style={{ color: 'var(--text-secondary)' }}> · {s.location}</span> : null}
              </span>
              <span style={{ color: '#16a34a', fontSize: 12, fontWeight: 700 }}>until {s.end_time}</span>
            </div>
          ))}
          {later.map(s => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '6px 12px', borderLeft: `3px solid ${ACADEMY_COLOR[s.academy ?? ''] ?? '#f5c518'}` }}>
              <span style={{ color: 'var(--text-primary)', fontSize: 13, fontWeight: 700, minWidth: 92 }}>{s.start_time}–{s.end_time}</span>
              <span style={{ color: 'var(--text-secondary)', fontSize: 13, flex: 1, minWidth: 180 }}>
                {s.team_name}{s.coach_name ? ` with ${s.coach_name}` : ''}{s.location ? ` · ${s.location}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
