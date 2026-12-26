import { NextRequest, NextResponse } from 'next/server'
import { readJson, badRequest } from '@/lib/api-fields'
import { findUserByEmail } from '@/lib/server/users'
import { signResetToken, RESET_TTL_SECONDS } from '@/lib/server/reset-token'
import { sendMail } from '@/lib/server/mailer'
import { hit, clientIp } from '@/lib/server/rate-limit'

// Always answers the same way, whether or not the email has an account, so the
// form can't be used to find out who is registered. At most 5 requests an hour
// per email and per visitor, counted across all server instances.
const WINDOW_SECONDS = 60 * 60
const MAX_REQUESTS = 5

const SAME_ANSWER = {
  ok: true,
  message: 'If that email belongs to an account, a reset link has been sent. It is valid for 1 hour.',
}

export async function POST(req: NextRequest) {
  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) return badRequest('Email is required')

  const [byEmail, byIp] = await Promise.all([
    hit(`reset:e:${email}`, WINDOW_SECONDS),
    hit(`reset:ip:${clientIp(req)}`, WINDOW_SECONDS),
  ])
  if (byEmail > MAX_REQUESTS || byIp > MAX_REQUESTS) {
    return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 })
  }

  try {
    const user = await findUserByEmail(email)
    if (user && !user.disabled) {
      // Never built from the request's Host header in production: a forged
      // Host would send the reset link to someone else's site.
      const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
      if (!configured && process.env.NODE_ENV === 'production') throw new Error('NEXT_PUBLIC_SITE_URL is not set')
      const origin = configured || req.nextUrl.origin
      const link = `${origin.replace(/\/$/, '')}/dashboard/reset-password?token=${signResetToken(user.id, user.password_hash)}`
      await sendMail(
        user.email,
        'Reset your Mila Academy password',
        `Hello ${user.name},\n\nUse this link to choose a new password (valid for ${RESET_TTL_SECONDS / 60} minutes, works once):\n\n${link}\n\nIf you didn't ask for this, ignore this email and your password stays the same.`,
      )
    }
  } catch (err) {
    console.error('[auth.forgot]', err instanceof Error ? err.message : err)
  }
  return NextResponse.json(SAME_ANSWER)
}
