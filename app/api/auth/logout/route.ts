import { NextResponse } from 'next/server'
import { clearSessionCookie, getSession } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

// Signing out ends the session on the server too, not just in this browser:
// the account's session version moves on, so a copied or stolen cookie stops
// working at once. This signs the account out on its other devices as well.
export async function POST() {
  const session = await getSession()
  if (session) {
    await getSupabaseAdmin().from('app_users')
      .update({ session_version: session.user.session_version + 1 })
      .eq('id', session.id).eq('session_version', session.user.session_version)
  }
  await clearSessionCookie()
  return NextResponse.json({ ok: true })
}
