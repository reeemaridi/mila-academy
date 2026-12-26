import { NextRequest, NextResponse, after } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { setSessionCookie } from '@/lib/api-auth'
import { readJson, badRequest } from '@/lib/api-fields'
import { verifyPassword, getDummyHash } from '@/lib/server/passwords'
import { findUserByEmail, isValidEmail, sessionUserFor } from '@/lib/server/users'
import { hit, peek, clear, clientIp } from '@/lib/server/rate-limit'

// Brute-force brake: after MAX_FAILURES wrong passwords for one email (or from
// one address) inside 15 minutes, further attempts are refused until the
// window passes. Counted across all server instances (lib/server/rate-limit.ts).
const WINDOW_SECONDS = 15 * 60
const MAX_FAILURES = 8
// One address gets more room, since a family or a club may share one.
const MAX_FAILURES_PER_IP = 30

const recordFailure = (key: string) => hit(key, WINDOW_SECONDS)

const invalid = () => NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 })

export async function POST(req: NextRequest) {
  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!email || !password) return badRequest('Email and password are required')

  const keys = [`login:e:${email}`, `login:ip:${clientIp(req)}`]
  const [byEmail, byIp] = await Promise.all(keys.map(peek))
  if (byEmail >= MAX_FAILURES || byIp >= MAX_FAILURES_PER_IP) {
    return NextResponse.json(
      { error: 'Too many failed attempts. Try again in 15 minutes.' },
      { status: 429 },
    )
  }

  // Not an email address at all: answer exactly like a wrong password without
  // sending it to the database (Supabase's firewall rejects SQL-looking text with
  // an HTML error page, which would otherwise surface as "database unreachable").
  if (!isValidEmail(email)) {
    await verifyPassword(password, await getDummyHash())
    await Promise.all(keys.map(recordFailure))
    return invalid()
  }

  let user
  try {
    user = await findUserByEmail(email)
  } catch (err) {
    console.error('[auth.login]', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { error: 'Sign-in is unavailable right now — the database could not be reached.' },
      { status: 503 },
    )
  }

  const ok = await verifyPassword(password, user?.password_hash ?? (await getDummyHash()))
  if (!user || !ok) {
    await Promise.all(keys.map(recordFailure))
    return invalid()
  }
  if (user.disabled) {
    return NextResponse.json({ error: 'This account has been disabled. Contact an administrator.' }, { status: 403 })
  }
  // A family login stops working while its student is archived (lib/api-auth.ts).
  if ((user.role === 'parent' || user.role === 'student') && user.student_id) {
    const { data: s } = await getSupabaseAdmin().from('students').select('archived_at').eq('id', user.student_id).maybeSingle()
    if (!s || s.archived_at) {
      return NextResponse.json({ error: 'This account is no longer active. Contact the academy.' }, { status: 403 })
    }
  }

  await clear(keys[0])
  await setSessionCookie(user)
  // Recorded after the response is sent: it is bookkeeping, and awaiting it
  // added a full database round trip to every sign-in.
  after(async () => {
    await getSupabaseAdmin()
      .from('app_users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', user.id)
  })

  return NextResponse.json({ user: sessionUserFor(user) })
}
