import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A stray package-lock.json in the user's home directory makes Next infer the
// wrong workspace root, which pulls the whole home folder into module
// resolution and file watching. Pin it to this project.
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// Browser protections sent with every page.
// - The site may not be shown inside another site's page (stops clickjacking).
// - Scripts, styles and connections only from this site and Supabase. Inline
//   scripts stay allowed because Next.js and the theme switcher need them.
// - HTTPS only, no guessing of file types, no referrer sent to other sites.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ')

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
]

// The dashboard and the API are private: never indexed by search engines, and
// no referrer at all, so a reset link's token can't leak to another site.
const PRIVATE_HEADERS = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      { source: '/dashboard/:path*', headers: PRIVATE_HEADERS },
      { source: '/dashboard', headers: PRIVATE_HEADERS },
      { source: '/api/:path*', headers: PRIVATE_HEADERS },
    ]
  },
  turbopack: {
    root: projectRoot,
  },
  images: {
    // Logos and photos uploaded from the dashboard are served from Supabase
    // Storage; next/image refuses remote hosts that aren't listed here.
    remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' }],
  },
};

export default nextConfig;
