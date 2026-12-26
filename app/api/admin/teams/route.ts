import { NextRequest, NextResponse } from 'next/server'
import { getSession, requireRole } from '@/lib/api-auth'
import { coachTeamIds } from '@/lib/server/coach-scope'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { TEAM_FIELDS, pick, readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'

export async function GET() {
  const session = await getSession()
  if (session?.role !== 'admin' && session?.role !== 'coach') return unauthorized()

  let query = getSupabaseAdmin().from('teams').select('*').order('name', { ascending: true })
  // A coach only gets their own teams, so every team picker lists just those.
  if (session.role === 'coach') query = query.in('id', await coachTeamIds(session))
  const { data, error } = await query
  if (error) return dbError('teams.list', error)
  return NextResponse.json({ data })
}

export async function POST(req: NextRequest) {
  if (!(await requireRole('admin'))) return unauthorized()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  if (typeof body.name !== 'string' || !body.name.trim()) {
    return badRequest('name is required')
  }
  if (body.academy !== 'MFA' && body.academy !== 'MBA') {
    return badRequest('academy must be MFA or MBA')
  }

  const values = pick(body, TEAM_FIELDS)
  values.name = body.name.trim()

  const { data, error } = await getSupabaseAdmin().from('teams').insert(values).select().single()
  if (error) return dbError('teams.create', error)
  return NextResponse.json({ data }, { status: 201 })
}
