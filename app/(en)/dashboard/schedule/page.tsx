'use client'

// Training schedule: a week or month calendar of every team's training
// sessions. Admins plan any team, coaches their own teams; parents and
// students see their own team's sessions (read-only).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { IconChevronLeft, IconChevronRight, IconPlus, IconMapPin, IconClock, IconUser, IconRepeat } from '@tabler/icons-react'
import { useRequireAccess } from '../hooks/useRequireAccess'
import { useSelectedAcademy } from '@/lib/use-session'
import { hasAccess } from '@/lib/auth'
import { fetchTeams, type TeamRow } from '../students/api'
import { PageHeader, Card, Button, Modal, TextField, SelectField, Toggle, ErrorBanner, Badge, api, confirmAction, GOLD } from '../components/admin-ui'
import { toast } from '../components/toast'
import {
  fetchTraining, beirutNow, addDays, startOfWeek, startOfMonth, weekdayIndex, formatDay, sessionState,
  ACADEMY_COLOR, type TrainingSession, type SessionState,
} from './data'

type View = 'week' | 'month'
type CoachOption = { id: string; name: string; session_name?: string; team_ids: string[] }

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

const STATE_STYLE: Record<SessionState, { label: string; color: string }> = {
  now:       { label: 'Training now', color: '#16a34a' },
  upcoming:  { label: 'Upcoming',     color: '#3b82f6' },
  done:      { label: 'Done',         color: '#6b7280' },
  cancelled: { label: 'Cancelled',    color: '#ef4444' },
}

export default function SchedulePage() {
  const { user, loading: guardLoading } = useRequireAccess('schedule')
  const selectedAcademy = useSelectedAcademy()
  const canEdit = !!user && hasAccess('schedule', 'create', user)

  const [today, setToday] = useState(() => beirutNow().date)
  const [view, setView] = useState<View>('week')
  const [anchor, setAnchor] = useState(() => beirutNow().date)
  const [teamFilter, setTeamFilter] = useState('')

  const [sessions, setSessions] = useState<TrainingSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion(v => v + 1), [])

  const [teams, setTeams] = useState<TeamRow[]>([])
  const [coaches, setCoaches] = useState<CoachOption[]>([])
  const [adding, setAdding] = useState<string | null>(null) // date to prefill
  const [open, setOpen] = useState<TrainingSession | null>(null)

  // Keep "now" fresh so the live badge moves on its own.
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => { setTick(n => n + 1); setToday(beirutNow().date) }, 60_000)
    return () => clearInterval(t)
  }, [])

  const range = useMemo(() => {
    if (view === 'week') { const from = startOfWeek(anchor); return { from, to: addDays(from, 6) } }
    const from = startOfWeek(startOfMonth(anchor))
    return { from, to: addDays(from, 41) }
  }, [view, anchor])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetchTraining(range.from, range.to)
      .then(list => { if (!cancelled) { setSessions(list); setError('') } })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the schedule') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [user, range, version])

  useEffect(() => {
    if (!canEdit) return
    fetchTeams().then(setTeams).catch(() => setTeams([]))
    if (user?.role === 'admin') {
      api<{ data: CoachOption[] }>('/api/admin/coaches').then(r => setCoaches(r.data)).catch(() => setCoaches([]))
    }
  }, [canEdit, user?.role])

  const visible = useMemo(() => sessions.filter(s =>
    (selectedAcademy === 'Both' || !s.academy || s.academy === selectedAcademy) &&
    (!teamFilter || s.team_id === teamFilter),
  ), [sessions, selectedAcademy, teamFilter])

  const byDay = useMemo(() => {
    const m = new Map<string, TrainingSession[]>()
    for (const s of visible) m.set(s.date, [...(m.get(s.date) ?? []), s])
    return m
  }, [visible])

  const teamOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const t of teams) seen.set(t.id, t.name)
    for (const s of sessions) if (!seen.has(s.team_id)) seen.set(s.team_id, s.team_name)
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [teams, sessions])

  const step = (dir: number) => setAnchor(a => view === 'week' ? addDays(a, dir * 7) : (() => {
    const [y, m] = a.split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 1 + dir, 1))
    return d.toISOString().slice(0, 10)
  })())

  const title = view === 'week'
    ? `${formatDay(range.from, { day: 'numeric', month: 'short' })} – ${formatDay(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : formatDay(startOfMonth(anchor), { month: 'long', year: 'numeric' })

  if (guardLoading || !user) return null

  return (
    <div>
      <style>{`
        .sched-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
        .sched-week > * { min-height: 180px; }
        @media (max-width: 1000px) {
          .sched-week { grid-template-columns: minmax(0, 1fr); }
          .sched-week > * { min-height: 0; }
        }
      `}</style>
      <PageHeader
        title="Training Schedule"
        subtitle={canEdit
          ? 'Every training session on one calendar. Click a day to plan a session, or a session to change or cancel it.'
          : 'Your team’s training sessions.'}
        actions={canEdit ? <Button onClick={() => setAdding(today)}><IconPlus size={16} /> Add session</Button> : undefined}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <Button variant="secondary" onClick={() => step(-1)} title="Previous"><IconChevronLeft size={16} /></Button>
        <Button variant="secondary" onClick={() => setAnchor(today)}>Today</Button>
        <Button variant="secondary" onClick={() => step(1)} title="Next"><IconChevronRight size={16} /></Button>
        <h2 style={{ color: 'var(--text-primary)', fontSize: 17, fontWeight: 700, margin: '0 8px', flex: 1, minWidth: 180 }}>{title}</h2>
        {teamOptions.length > 1 && (
          <select value={teamFilter} onChange={e => setTeamFilter(e.target.value)} aria-label="Filter by team" style={selectStyle}>
            <option value="">All teams</option>
            {teamOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        )}
        <div role="group" aria-label="View" style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
          {(['week', 'month'] as View[]).map(v => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v} style={{
              padding: '8px 14px', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
              backgroundColor: view === v ? GOLD : 'transparent', color: view === v ? '#111' : 'var(--text-secondary)',
            }}>{v === 'week' ? 'Week' : 'Month'}</button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={reload} />}

      {view === 'week' ? (
        <div className="sched-week">
          {Array.from({ length: 7 }, (_, i) => addDays(range.from, i)).map(day => {
            const list = byDay.get(day) ?? []
            const isToday = day === today
            return (
              <Card key={day} style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8, borderColor: isToday ? GOLD : undefined }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <span style={{ color: isToday ? GOLD : 'var(--text-secondary)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
                    {WEEKDAYS[weekdayIndex(day)]} {formatDay(day, { day: 'numeric', month: 'short' })}
                  </span>
                  {canEdit && (
                    <button onClick={() => setAdding(day)} aria-label={`Add a session on ${day}`} title="Add a session"
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2, display: 'flex' }}>
                      <IconPlus size={15} />
                    </button>
                  )}
                </div>
                {list.length === 0
                  ? <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{loading ? '…' : 'No training'}</span>
                  : list.map(s => <SessionCard key={s.id} s={s} onClick={() => setOpen(s)} />)}
              </Card>
            )
          })}
        </div>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
            {WEEKDAYS.map(d => (
              <div key={d} style={{ padding: '8px 6px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', borderBottom: '1px solid var(--border)', textAlign: 'center' }}>{d}</div>
            ))}
            {Array.from({ length: 42 }, (_, i) => addDays(range.from, i)).map(day => {
              const list = byDay.get(day) ?? []
              const inMonth = day.slice(0, 7) === anchor.slice(0, 7)
              const isToday = day === today
              return (
                <button key={day} onClick={() => { setAnchor(day); setView('week') }} title="Open this week"
                  style={{
                    minHeight: 92, padding: 6, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                    background: 'none', border: 'none', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)',
                    opacity: inMonth ? 1 : 0.45, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0,
                  }}>
                  <span style={{
                    fontSize: 12, fontWeight: 700, color: isToday ? '#111' : 'var(--text-secondary)',
                    backgroundColor: isToday ? GOLD : 'transparent', borderRadius: 10, padding: '1px 6px', alignSelf: 'flex-start',
                  }}>{Number(day.slice(8))}</span>
                  {list.slice(0, 3).map(s => (
                    <span key={s.id} style={{
                      fontSize: 11, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      borderLeft: `3px solid ${ACADEMY_COLOR[s.academy ?? ''] ?? GOLD}`, paddingLeft: 4,
                      textDecoration: s.cancelled ? 'line-through' : 'none',
                    }}>{s.start_time} {s.team_name}</span>
                  ))}
                  {list.length > 3 && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{list.length - 3} more</span>}
                </button>
              )
            })}
          </div>
        </Card>
      )}

      {!loading && !error && visible.length === 0 && (
        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 14 }}>
          No training sessions {view === 'week' ? 'this week' : 'this month'}.{canEdit ? ' Use “Add session” to plan one.' : ''}
        </p>
      )}

      {adding !== null && (
        <SessionForm
          date={adding} teams={teams} coaches={coaches} isAdmin={user.role === 'admin'}
          onClose={() => setAdding(null)}
          onSaved={(n) => { setAdding(null); toast(n > 1 ? `${n} weekly sessions added` : 'Session added', 'success'); reload() }}
        />
      )}
      {open && (
        <SessionDetails
          s={open} canEdit={canEdit} teams={teams} coaches={coaches} isAdmin={user.role === 'admin'}
          onClose={() => setOpen(null)}
          onChanged={(msg) => { setOpen(null); toast(msg, 'success'); reload() }}
        />
      )}
    </div>
  )
}

const selectStyle: React.CSSProperties = {
  padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)',
  color: 'var(--text-primary)', fontSize: 13, fontFamily: 'inherit', cursor: 'pointer',
}

function SessionCard({ s, onClick }: { s: TrainingSession; onClick: () => void }) {
  const state = sessionState(s)
  const accent = ACADEMY_COLOR[s.academy ?? ''] ?? GOLD
  return (
    <button onClick={onClick} style={{
      textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', width: '100%',
      backgroundColor: state === 'now' ? 'rgba(22,163,74,0.12)' : 'var(--bg)',
      border: `1px solid ${state === 'now' ? 'rgba(22,163,74,0.5)' : 'var(--border)'}`, borderLeft: `3px solid ${accent}`,
      borderRadius: 8, padding: '7px 8px', display: 'flex', flexDirection: 'column', gap: 2,
      opacity: state === 'done' || state === 'cancelled' ? 0.6 : 1,
    }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', textDecoration: s.cancelled ? 'line-through' : 'none' }}>
        {s.start_time}–{s.end_time}
      </span>
      <span style={{ fontSize: 12, color: 'var(--text-primary)', fontWeight: 600 }}>{s.team_name}</span>
      {s.coach_name && <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{s.coach_name}</span>}
      {s.location && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.location}</span>}
      {(state === 'now' || state === 'cancelled') && (
        <span style={{ fontSize: 10, fontWeight: 800, color: STATE_STYLE[state].color, textTransform: 'uppercase', marginTop: 2 }}>
          {state === 'now' ? '● ' : ''}{STATE_STYLE[state].label}
        </span>
      )}
    </button>
  )
}

function SessionForm({
  date, teams, coaches, isAdmin, onClose, onSaved,
}: {
  date: string; teams: TeamRow[]; coaches: CoachOption[]; isAdmin: boolean
  onClose: () => void; onSaved: (count: number) => void
}) {
  const [teamId, setTeamId] = useState(teams.length === 1 ? teams[0].id : '')
  const [coachId, setCoachId] = useState('')
  const [day, setDay] = useState(date)
  const [start, setStart] = useState('17:00')
  const [end, setEnd] = useState('18:30')
  const [location, setLocation] = useState('')
  const [notes, setNotes] = useState('')
  const [repeat, setRepeat] = useState(false)
  const [weeks, setWeeks] = useState('8')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const team = teams.find(t => t.id === teamId)
  const teamCoach = coaches.find(c => c.id === team?.coach_id)

  async function save() {
    setError('')
    if (!teamId) return setError('Pick a team')
    if (!day) return setError('Pick a date')
    if (end <= start) return setError('The session must end after it starts')
    const n = repeat ? Number(weeks) : 1
    if (!Number.isInteger(n) || n < 1 || n > 26) return setError('Repeat for 1 to 26 weeks')
    setSaving(true)
    try {
      const res = await api<{ data: unknown[] }>('/api/training', {
        method: 'POST',
        json: { team_id: teamId, ...(isAdmin && coachId ? { coach_id: coachId } : {}), date: day, start_time: start, end_time: end, location, notes, repeat_weeks: n },
      })
      onSaved(res.data.length)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
      setSaving(false)
    }
  }

  return (
    <Modal title="Add training session" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
    </>}>
      <SelectField label="Team" value={teamId} onChange={setTeamId}
        options={[{ value: '', label: teams.length ? 'Pick a team' : 'No teams yet' }, ...teams.map(t => ({ value: t.id, label: `${t.name} (${t.academy})` }))]} />
      {isAdmin && (
        <SelectField label="Coach" value={coachId} onChange={setCoachId}
          help={teamCoach ? `Leave as is for the team’s coach, ${teamCoach.name}.` : undefined}
          options={[{ value: '', label: teamCoach ? `Team’s coach (${teamCoach.name})` : 'Team’s coach' }, ...coaches.map(c => ({ value: c.id, label: c.name }))]} />
      )}
      <TextField label="Date" type="date" value={day} onChange={setDay} required />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <TextField label="Starts" type="time" value={start} onChange={setStart} required />
        <TextField label="Ends" type="time" value={end} onChange={setEnd} required />
      </div>
      <TextField label="Location" value={location} onChange={setLocation} placeholder="e.g. Main pitch, Baissour" />
      <Toggle label="Repeat every week" checked={repeat} onChange={setRepeat} help="Same day and time each week. You can still change or cancel a single week later." />
      {repeat && <TextField label="For how many weeks?" type="number" value={weeks} onChange={setWeeks} help="1 to 26 weeks" />}
      <TextField label="Notes for staff" value={notes} onChange={setNotes} multiline rows={2} help="Only admins and coaches see these." />
      {error && <p role="alert" style={{ color: '#f87171', fontSize: 13, margin: 0 }}>{error}</p>}
    </Modal>
  )
}

function SessionDetails({
  s, canEdit, teams, coaches, isAdmin, onClose, onChanged,
}: {
  s: TrainingSession; canEdit: boolean; teams: TeamRow[]; coaches: CoachOption[]; isAdmin: boolean
  onClose: () => void; onChanged: (message: string) => void
}) {
  const state = sessionState(s)
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState(s.date)
  const [start, setStart] = useState(s.start_time)
  const [end, setEnd] = useState(s.end_time)
  const [location, setLocation] = useState(s.location)
  const [notes, setNotes] = useState(s.notes)
  const [coachId, setCoachId] = useState(s.coach_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true); setError('')
    try { await fn(); onChanged(message) } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); setBusy(false) }
  }

  const saveEdit = () => {
    if (end <= start) return setError('The session must end after it starts')
    run(() => api(`/api/training/${s.id}`, {
      method: 'PATCH',
      json: { date: day, start_time: start, end_time: end, location, notes, ...(isAdmin ? { coach_id: coachId || null } : {}) },
    }), 'Session updated')
  }
  const toggleCancel = () => run(() => api(`/api/training/${s.id}`, { method: 'PATCH', json: { cancelled: !s.cancelled } }),
    s.cancelled ? 'Session restored' : 'Session cancelled')
  const remove = (series: boolean) => {
    if (!confirmAction(series ? 'Delete this session and every later week of it?' : 'Delete this session?')) return
    run(() => api(`/api/training/${s.id}${series ? '?series=1' : ''}`, { method: 'DELETE' }), series ? 'Sessions deleted' : 'Session deleted')
  }

  const teamName = teams.find(t => t.id === s.team_id)?.name ?? s.team_name

  return (
    <Modal title={`${teamName} training`} onClose={onClose} footer={canEdit ? (editing ? <>
      <Button variant="secondary" onClick={() => setEditing(false)}>Back</Button>
      <Button onClick={saveEdit} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
    </> : <>
      {s.series_id && <Button variant="ghost" onClick={() => remove(true)} disabled={busy}>Delete this and later weeks</Button>}
      <Button variant="ghost" onClick={() => remove(false)} disabled={busy}>Delete</Button>
      <Button variant="secondary" onClick={toggleCancel} disabled={busy}>{s.cancelled ? 'Restore session' : 'Cancel session'}</Button>
      <Button onClick={() => setEditing(true)} disabled={busy}>Edit</Button>
    </>) : undefined}>
      {editing ? (
        <>
          {isAdmin && (
            <SelectField label="Coach" value={coachId} onChange={setCoachId}
              options={[{ value: '', label: 'No coach' }, ...coaches.map(c => ({ value: c.id, label: c.name }))]} />
          )}
          <TextField label="Date" type="date" value={day} onChange={setDay} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <TextField label="Starts" type="time" value={start} onChange={setStart} />
            <TextField label="Ends" type="time" value={end} onChange={setEnd} />
          </div>
          <TextField label="Location" value={location} onChange={setLocation} />
          <TextField label="Notes for staff" value={notes} onChange={setNotes} multiline rows={2} />
          {s.series_id && <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: 0 }}>This changes this week only; the other weeks stay as they are.</p>}
        </>
      ) : (
        <>
          <div><Badge color={STATE_STYLE[state].color}>{STATE_STYLE[state].label}</Badge></div>
          <Row Icon={IconClock} text={`${formatDay(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${s.start_time}–${s.end_time}`} />
          {s.coach_name && <Row Icon={IconUser} text={s.coach_name} />}
          {s.location && <Row Icon={IconMapPin} text={s.location} />}
          {s.series_id && <Row Icon={IconRepeat} text="Repeats weekly" />}
          {canEdit && s.notes && <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: 0, whiteSpace: 'pre-wrap' }}>{s.notes}</p>}
          {canEdit && s.created_by && <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: 0 }}>Added by {s.created_by}</p>}
        </>
      )}
      {error && <p role="alert" style={{ color: '#f87171', fontSize: 13, margin: 0 }}>{error}</p>}
    </Modal>
  )
}

function Row({ Icon, text }: { Icon: typeof IconClock; text: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)', fontSize: 14 }}>
      <Icon size={17} stroke={1.8} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      <span>{text}</span>
    </div>
  )
}
