import type { MetadataRoute } from 'next'

// The public site may be indexed; the dashboard and the API may not.
export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, '')
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/dashboard', '/api'] }],
    ...(site ? { host: site } : {}),
  }
}
