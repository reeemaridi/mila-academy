import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { pick, readJson, dbError, badRequest, unauthorized, notFound } from '@/lib/api-fields'
import { isUuid } from '@/lib/server/documents'
import { mayUseTeam } from '@/lib/server/student-scope'
import { MATCH_COLUMNS, MATCH_FIELDS, matchProblem, withResult } from '@/lib/server/matches'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

async function load(id: string) {
  const { data } = await getSupabaseAdmin().from('matches')
    .select('id, team_id, status, score_us, score_them').eq('id', id).maybeSingle()
  return data as { id: string; team_id: string | null; status: string; score_us: number; score_them: number } | null
}

// PATCH any of the match fields (lineup, live score, status, notes, …). Admins,
// and coaches for their own teams.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const { id } = await params
  if (!isUuid(id)) return notFound('Match not found')
  const row = await load(id)
  if (!row) return notFound('Match not found')
  if (!(await mayUseTeam(session, row.team_id))) return forbidden()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  const values = pick(body, MATCH_FIELDS)
  if (Object.keys(values).length === 0) return badRequest('No updatable fields provided')
  const problem = matchProblem(values)
  if (problem) return badRequest(problem)
  if (Object.hasOwn(values, 'team_id') && values.team_id !== row.team_id && !(await mayUseTeam(session, values.team_id as string))) return forbidden()
  if (typeof values.opponent === 'string') values.opponent = values.opponent.trim()

  const { data, error } = await getSupabaseAdmin().from('matches')
    .update(withResult(values, row)).eq('id', id).select(MATCH_COLUMNS).single()
  if (error) return dbError('matches.update', error)
  return NextResponse.json({ data })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return unauthorized()
  if (session.role !== 'admin' && session.role !== 'coach') return forbidden()

  const { id } = await params
  if (!isUuid(id)) return notFound('Match not found')
  const row = await load(id)
  if (!row) return notFound('Match not found')
  if (!(await mayUseTeam(session, row.team_id))) return forbidden()

  const { error } = await getSupabaseAdmin().from('matches').delete().eq('id', id)
  if (error) return dbError('matches.delete', error)
  return NextResponse.json({ ok: true })
}
