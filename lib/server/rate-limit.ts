import 'server-only'
import type { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

// Attempt counters shared by every server instance (sign-in, password reset,
// the enquiry form). They live in the `rate_limits` table, see
// supabase/migration_security.sql. If that table can't be reached, the
// counters fall back to this instance's memory, so a database problem never
// locks everyone out or lets the form break.

const memory = new Map<string, { count: number; resetAt: number }>()

function memoryHit(key: string, windowSeconds: number): number {
  const now = Date.now()
  const m = memory.get(key)
  if (!m || m.resetAt < now) { memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 }); return 1 }
  m.count += 1
  if (memory.size > 5000) memory.clear()
  return m.count
}

/** Count one more attempt for `key` and return the total inside the current window. */
export async function hit(key: string, windowSeconds: number): Promise<number> {
  try {
    const { data, error } = await getSupabaseAdmin().rpc('hit_rate_limit', { p_key: key, p_window_seconds: windowSeconds })
    if (error || typeof data !== 'number') throw error ?? new Error('no count')
    return data
  } catch {
    return memoryHit(key, windowSeconds)
  }
}

/** How many attempts `key` has made in its current window, without counting a new one. */
export async function peek(key: string): Promise<number> {
  try {
    const { data, error } = await getSupabaseAdmin().from('rate_limits').select('count, reset_at').eq('key', key).maybeSingle()
    if (error) throw error
    return data && new Date(data.reset_at as string).getTime() > Date.now() ? (data.count as number) : 0
  } catch {
    const m = memory.get(key)
    return m && m.resetAt > Date.now() ? m.count : 0
  }
}

/** Forget the attempts for `key` (after a successful sign-in). */
export async function clear(key: string): Promise<void> {
  memory.delete(key)
  try { await getSupabaseAdmin().from('rate_limits').delete().eq('key', key) } catch { /* best effort */ }
}

/**
 * The visitor's address. Netlify sets x-nf-client-connection-ip itself and a
 * visitor cannot override it; x-forwarded-for's first entry can be forged, so
 * it is only used when the Netlify header is missing (local development).
 */
export function clientIp(req: NextRequest): string {
  return req.headers.get('x-nf-client-connection-ip')?.trim()
    || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'local'
}
