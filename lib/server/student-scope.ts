import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import type { ApiSession } from '@/lib/api-auth'
import { coachTeamIds, inCoachScope } from '@/lib/server/coach-scope'

/**
 * Whether this admin or coach may record things (ratings, notes) for every one
 * of these students. Admins may; a coach only for students in their own teams
 * (or academies, if no team is assigned). Other roles may not.
 */
export async function mayWriteStudents(session: ApiSession, ids: string[]): Promise<boolean> {
  if (session.role === 'admin') return true
  if (session.role !== 'coach') return false
  const { data, error } = await getSupabaseAdmin().from('students').select('id, team_id, academy').in('id', ids)
  if (error || !data || data.length !== new Set(ids).size) return false
  const teams = await coachTeamIds(session)
  return data.every(s => inCoachScope(teams, session, s))
}

/** Whether a coach may manage this team (admins always may). */
export async function mayUseTeam(session: ApiSession, teamId: string | null): Promise<boolean> {
  if (session.role === 'admin') return true
  if (session.role !== 'coach' || !teamId) return false
  const ids = await coachTeamIds(session)
  if (ids) return ids.includes(teamId)
  const { data } = await getSupabaseAdmin().from('teams').select('academy').eq('id', teamId).maybeSingle()
  return !!data && session.academies.includes(data.academy as string)
}
