import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import type { ApiSession } from '@/lib/api-auth'

// Which teams a coach account may work with.
//
// The coach's profile (the `coaches` row with the same email as their sign-in)
// lists their teams, and that list is the source of truth, so an administrator
// changes a coach's teams in one place (matched by email, or else by exact
// name). Without a matching profile the single
// team on the account is used. A coach with no teams sees no players at all:
// access never widens to a whole academy, and an archived profile means no
// teams.

/** Matches no team, so `.in('team_id', ...)` returns nothing. */
const NO_TEAM = '00000000-0000-0000-0000-000000000000'

const TTL_MS = 10_000
const cache = new Map<string, { ids: string[]; profileId: string | null; at: number }>()

/** Forget cached team lists (called when a coach profile changes). */
export function clearCoachScopeCache(): void {
  cache.clear()
}

/** The team ids a coach is limited to. Never empty: no teams gives a list that matches nothing. */
export async function coachTeamIds(session: ApiSession): Promise<string[]> {
  return (await coachProfile(session)).ids
}

/** The id of the coach's own profile (the `coaches` row), or null if none matches. */
export async function coachProfileId(session: ApiSession): Promise<string | null> {
  return (await coachProfile(session)).profileId
}

async function coachProfile(session: ApiSession): Promise<{ ids: string[]; profileId: string | null }> {
  const email = session.user.email.trim().toLowerCase()
  const hit = cache.get(email)
  if (hit && Date.now() - hit.at < TTL_MS) return hit

  const escape = (v: string) => v.replace(/[\\%_]/g, c => `\\${c}`)
  const lookup = (column: 'email' | 'name', value: string) => getSupabaseAdmin()
    .from('coaches')
    .select('id, team_ids, archived_at')
    .ilike(column, escape(value))
    .order('archived_at', { ascending: false, nullsFirst: true })
    .limit(1)
    .maybeSingle()
  // Matched by email; failing that, by the exact name an administrator gave
  // both the sign-in and the coach profile (some profiles carry a different
  // email from the one the coach signs in with). The name is only trusted when
  // exactly one active profile carries it: two coaches with the same name get
  // no access by name rather than each other's teams.
  let { data } = await lookup('email', email)
  const name = session.user.name?.trim()
  if (!data && name) {
    const { data: byName } = await getSupabaseAdmin().from('coaches')
      .select('id, team_ids, archived_at').ilike('name', escape(name)).is('archived_at', null).limit(2)
    if (byName?.length === 1) data = byName[0]
  }
  let ids: string[]
  if (data) ids = data.archived_at ? [] : ((data.team_ids as string[] | null) ?? [])
  else ids = session.teamId ? [session.teamId] : []
  if (ids.length === 0) ids = [NO_TEAM]

  const result = { ids, profileId: data && !data.archived_at ? (data.id as string) : null }
  cache.set(email, { ...result, at: Date.now() })
  if (cache.size > 200) cache.clear()
  return result
}

/** Whether a coach may see a student with this team. */
export function inCoachScope(
  ids: string[],
  _session: Pick<ApiSession, 'academies'>,
  student: { team_id: string | null; academy: string },
): boolean {
  return !!student.team_id && ids.includes(student.team_id)
}
