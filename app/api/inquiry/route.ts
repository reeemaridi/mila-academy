import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { readJson, badRequest, dbError } from '@/lib/api-fields'
import { isValidEmail, normalizeEmail } from '@/lib/server/users'
import { hit, clientIp } from '@/lib/server/rate-limit'

// The website's enrollment form. It used to write straight into the database
// with the public key, with no limits at all; now it comes through here, which
// checks every field, quietly drops bots, and limits how often one visitor can
// send. Only the fields below can be set (never `handled`, ids or dates).

const WINDOW_SECONDS = 60 * 60
const MAX_PER_VISITOR = 5
const ACADEMIES = new Set(['mfa', 'mba'])

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function POST(req: NextRequest) {
  const body = await readJson(req)
  if (!body) return badRequest('Invalid request')

  // Honeypot: a field people never see. Bots fill it; pretend it worked.
  if (text(body.website, 200)) return NextResponse.json({ ok: true })

  if ((await hit(`inquiry:ip:${clientIp(req)}`, WINDOW_SECONDS)) > MAX_PER_VISITOR) {
    return NextResponse.json({ error: 'Too many messages. Please try again later or contact us on WhatsApp.' }, { status: 429 })
  }

  const name = text(body.name, 100)
  const email = normalizeEmail(text(body.email, 200))
  const phone = text(body.phone, 30)
  const academy = text(body.academy, 20)
  const message = text(body.message, 2000)
  const age = body.child_age === null || body.child_age === '' || body.child_age === undefined ? null : Number(body.child_age)

  if (!name) return badRequest('Enter your name')
  if (!isValidEmail(email)) return badRequest('Enter a valid email address')
  if (phone && !/^[0-9+()\-.\s]{4,30}$/.test(phone)) return badRequest('Enter a valid phone number')
  if (age !== null && !(Number.isInteger(age) && age >= 2 && age <= 25)) return badRequest('Enter the child’s age (2 to 25)')
  if (!ACADEMIES.has(academy)) return badRequest('Pick an academy')

  const { error } = await getSupabaseAdmin().from('enrollment_inquiries').insert({
    name, email, phone, child_age: age, academy, message: message || null,
  })
  if (error) return dbError('inquiry.create', error)
  return NextResponse.json({ ok: true }, { status: 201 })
}
