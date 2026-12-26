import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { pick, readJson, dbError, badRequest, unauthorized, notFound } from '@/lib/api-fields'
import { mayUseTeam } from '@/lib/server/student-scope'
import { TRAINING_COLUMNS, TRAINING_FIELDS, trainingProblem, shapeTraining, isUuid } from '@/lib/server/training'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

/** The session, if this admin or coach may change it. */
async function editable(id: string) {
  const session = await getSession()
  if (!session) return { error: unauthorized() }
  if (session.role !== 'admin' && session.role !== 'coach') return { error: forbidden() }
  if (!isUuid(id)) return { error: notFound('Session not found') }
  const { data: row } = await getSupabaseAdmin().from('training_sessions')
    .select('id, series_id, team_id, date, start_time, end_time').eq('id', id).maybeSingle()
  if (!row) return { error: notFound('Session not found') }
  if (!(await mayUseTeam(session, row.team_id as string))) return { error: forbidden() }
  return { session, row }
}

// PATCH { date?, start_time?, end_time?, location?, notes?, cancelled?, team_id?, coach_id? }
// Changes this one session only (one week of a repeating series).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await editable(id)
  if ('error' in found) return found.error
  const { session, row } = found

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  const values = pick(body, TRAINING_FIELDS)
  if (session.role === 'coach') delete values.coach_id
  if (Object.keys(values).length === 0) return badRequest('Nothing to change')
  const problem = trainingProblem({ start_time: row.start_time, end_time: row.end_time, ...values })
  if (problem) return badRequest(problem)
  if (Object.hasOwn(values, 'team_id') && !(await mayUseTeam(session, values.team_id as string))) return forbidden()
  if (typeof values.location === 'string') values.location = values.location.trim()
  if (typeof values.notes === 'string') values.notes = values.notes.trim()

  const { data, error } = await getSupabaseAdmin().from('training_sessions')
    .update(values).eq('id', id).select(TRAINING_COLUMNS).maybeSingle()
  if (error) return dbError('training.update', error)
  if (!data) return notFound('Session not found')
  return NextResponse.json({ data: shapeTraining(data as Record<string, unknown>) })
}

// DELETE            → this session only
// DELETE ?series=1  → this session and every later week of its series
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const found = await editable(id)
  if ('error' in found) return found.error
  const { row } = found

  const db = getSupabaseAdmin()
  const wholeSeries = req.nextUrl.searchParams.get('series') === '1' && row.series_id
  const query = wholeSeries
    ? db.from('training_sessions').delete({ count: 'exact' }).eq('series_id', row.series_id as string).gte('date', row.date as string).eq('team_id', row.team_id as string)
    : db.from('training_sessions').delete({ count: 'exact' }).eq('id', id)
  const { error, count } = await query
  if (error) return dbError('training.delete', error)
  return NextResponse.json({ ok: true, deleted: count ?? 0 })
}
