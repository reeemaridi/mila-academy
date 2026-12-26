import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySession } from '@/lib/session-token'

const PUBLIC_PATHS = ['/dashboard/login', '/dashboard/forgot-password', '/dashboard/reset-password']
// API routes that need a signed-in session before they are even reached.
const PROTECTED_API = ['/api/admin', '/api/documents', '/api/attendance', '/api/ratings', '/api/matches', '/api/training']

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * A change (POST, PATCH, DELETE…) must come from this site's own pages. The
 * session cookie is already SameSite=Lax, which stops most cross-site
 * requests; this is the second lock: browsers say where a request came from
 * (Sec-Fetch-Site, or Origin), and anything from another site is refused.
 */
function crossSite(request: NextRequest): boolean {
  if (SAFE_METHODS.has(request.method)) return false
  const site = request.headers.get('sec-fetch-site')
  if (site) return site !== 'same-origin' && site !== 'none'
  const origin = request.headers.get('origin')
  if (!origin) return false
  try { return new URL(origin).host !== request.nextUrl.host } catch { return true }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/api/') && crossSite(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Always allow the login page through, and the API routes that check
  // sign-in themselves (sign-in, password reset, the public enquiry form).
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next()
  if (pathname.startsWith('/api/') && !PROTECTED_API.some(p => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next()
  }

  // A validly signed, unexpired session cookie (issued by /api/auth/login).
  // This is a cheap first gate with no database call; each API route still
  // re-checks the account itself via lib/api-auth.ts getSession().
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value)
  if (session) {
    // Signed in with a temporary password: the only thing allowed is choosing a
    // new one (/api/auth/*, which this proxy does not cover). Enforced here, not
    // just by the screen that redirects to the password form.
    if (session.mcp && pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Choose a new password first.' }, { status: 403 })
    }
    return NextResponse.next()
  }

  // It answers API calls with JSON — redirecting an API call to an HTML login
  // page would surface to fetch() as an unhelpful parse error.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  return NextResponse.redirect(new URL('/dashboard/login', request.url))
}

export const config = {
  matcher: ['/dashboard/:path*', '/api/:path*'],
}
