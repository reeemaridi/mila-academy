'use client'
import { lockScroll } from '@/lib/scroll-lock'
import { useState, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { scrollToSection } from '@/lib/scroll'
import { useTheme, toggleTheme } from '@/lib/theme'
import { useSession } from '@/lib/use-session'
import type { SiteContent } from '@/lib/content-schema'
import { useLang } from './LangProvider'
import { ui, localePath, otherLangPath, LANG_NAME } from '@/lib/i18n'

const NAV_LINKS = [
  { key: 'nav_home',     id: 'hero'     },
  { key: 'nav_about',    id: 'about'    },
  { key: 'nav_programs', id: 'programs' },
  { key: 'nav_gallery',  id: 'gallery'  },
  { key: 'nav_contact',  id: 'contact'  },
] as const

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  )
}

function MenuIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <line x1="3" y1="7" x2="21" y2="7" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="17" x2="21" y2="17" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

export default function Navbar({
  content,
  hasGallery = true,
  hasPrograms = true,
}: { content: SiteContent; hasGallery?: boolean; hasPrograms?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const theme = useTheme()
  const router = useRouter()
  const lang = useLang()
  const t = ui(lang)
  const other = otherLangPath(usePathname())
  // One way in for everyone: "Log in" for visitors (parents included — the only
  // entry point before was a footer link labelled "Staff Login"), "Dashboard"
  // once signed in. Read from the browser's copy of the session rather than
  // asking /api/auth/me: the public pages are served as cached static files,
  // and a request here would make every anonymous visit a server function call.
  // The server renders "Log in", which is right for nearly every visitor.
  const { user } = useSession()
  const account = user
    ? { href: '/dashboard',       label: t.account_dashboard }
    : { href: '/dashboard/login', label: t.account_login }
  // A nav item whose section isn't on the page is a dead link — Programs and
  // Gallery each render nothing when their table is empty.
  const navLinks = NAV_LINKS.filter(l =>
    (l.id !== 'gallery'  || hasGallery) &&
    (l.id !== 'programs' || hasPrograms)
  ).map(l => ({ id: l.id, label: content[l.key] }))

  useEffect(() => {
    if (!menuOpen) return
    return lockScroll()
  }, [menuOpen])

  // Esc closes the fullscreen mobile menu — it was previously dismissable only
  // by hitting the small × or picking a link.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  function handleNav(id: string) {
    setMenuOpen(false)
    // Falls back to the homepage anchor when the section isn't on this page
    // (the academy pages render only #programs and #enroll).
    if (!scrollToSection(id === 'hero' ? 'top' : id)) {
      router.push(localePath(`/#${id}`, lang))
    }
  }

  return (
    <>
      <style>{`
        .nb-link {
          background: none; border: none;
          color: var(--color-text); font-size: 13px;
          font-family: inherit; cursor: pointer;
          transition: color 0.15s ease, background-color 0.15s ease;
          white-space: nowrap;
          min-height: 44px; padding: 0 12px; border-radius: 8px;
          display: inline-flex; align-items: center;
        }
        .nb-link:hover { color: var(--color-gold); background-color: rgba(var(--color-gold-rgb), 0.1); }
        .nb-join {
          background: none; border: none; padding: 0;
          color: var(--color-text-dim); font-size: 13px;
          font-family: inherit; cursor: pointer;
          transition: color 0.15s ease; white-space: nowrap;
          min-height: 44px; display: inline-flex; align-items: center;
        }
        .nb-join:hover { color: var(--color-text); }
        .nb-dash {
          color: var(--color-gold); font-size: 13px; font-weight: 600; text-decoration: none;
          border: 1px solid rgba(var(--color-gold-rgb), 0.4); border-radius: 8px;
          padding: 0 12px; min-height: 36px; display: inline-flex; align-items: center;
          white-space: nowrap; margin-inline-end: 8px; transition: background-color 0.15s ease;
        }
        .nb-dash:hover { background-color: rgba(var(--color-gold-rgb), 0.1); }
        /* Language + theme: one pill, two buttons. */
        .nb-seg {
          display: inline-flex; align-items: stretch; flex-shrink: 0;
          border: 1px solid var(--color-border); border-radius: 10px; overflow: hidden;
          background-color: var(--color-surface);
        }
        .nb-seg-btn {
          background: none; border: none; font-family: inherit; text-decoration: none; cursor: pointer;
          color: var(--color-text-dim); font-size: 13px; font-weight: 600; white-space: nowrap;
          display: inline-flex; align-items: center; justify-content: center;
          min-height: 40px; min-width: 40px; padding: 0 12px;
          transition: color 0.15s ease, background-color 0.15s ease;
        }
        .nb-seg-btn + .nb-seg-btn { border-inline-start: 1px solid var(--color-border); }
        .nb-seg-btn:hover { color: var(--color-gold); background-color: rgba(var(--color-gold-rgb), 0.1); }
        .nb-seg-btn:focus-visible { outline: 2px solid var(--color-gold); outline-offset: -2px; }
        .nb-hamburger {
          background: none; border: none; color: var(--color-text);
          cursor: pointer; padding: 8px; display: none;
          align-items: center; justify-content: center;
          min-height: 44px; min-width: 44px;
        }
        @media (max-width: 768px) {
          .nb-center { display: none !important; }
          .nb-hamburger { display: flex !important; }
          .nb-bar { padding: 0 14px !important; }
        }
        /* Phones: brand, account link, Enroll, theme and hamburger don't all
           fit — measured, the hamburger was pushed off-screen at 375/390px.
           Enroll gives way: it is on the page many times over (hero, every
           programme card, the contact form, WhatsApp) and in the menu, while
           the account link is the only way in besides the footer. */
        @media (max-width: 430px) {
          .nb-join { display: none !important; }
          .nb-dash { padding: 0 10px; margin-inline-end: 2px; font-size: 12px; }
        }
        @media (max-width: 360px) {
          .nb-bar { padding: 0 10px !important; }
          .nb-dash { padding: 0 8px; }
        }
        /* Mobile overlay links */
        .mob-link {
          background: none; border: none; color: var(--color-text);
          font-size: 20px; font-weight: 600; font-family: inherit;
          cursor: pointer; padding: 12px 32px; min-height: 44px;
          text-align: center;
        }
      `}</style>

      {/* ── Navbar bar ──────────────────────────────────────────────────────────── */}
      <nav className="nb-bar" style={{
        position: 'fixed', top: 0, left: 0, right: 0,
        height: 60, zIndex: 1000,
        backgroundColor: 'var(--nav-bg)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--color-border)',
        display: 'flex', alignItems: 'center',
        padding: '0 24px', gap: 0,
      }}>
        {/* Left: brand */}
        <span style={{
          color: 'var(--color-text)', fontSize: 13, fontWeight: 600,
          letterSpacing: '0.08em', whiteSpace: 'nowrap', flexShrink: 0,
        }}>
          {content.brand_name}
        </span>

        {/* Center: nav links */}
        <div className="nb-center" style={{
          flex: 1, display: 'flex', alignItems: 'center',
          justifyContent: 'center', gap: 32,
        }}>
          {navLinks.map(l => (
            <button key={l.id} className="nb-link" onClick={() => handleNav(l.id)}>
              {l.label}
            </button>
          ))}
        </div>

        {/* Spacer on desktop when center is hidden */}
        <div style={{ flex: 1 }} className="nb-center" aria-hidden />

        {/* Right: enroll + theme + hamburger */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginInlineStart: 'auto' }}>
          <a className="nb-dash" href={account.href}>{account.label}</a>
          <button className="nb-join" onClick={() => handleNav('contact')} style={{ marginInlineEnd: 8 }}>
            {content.nav_enroll}
          </button>
          <div className="nb-seg" role="group">
            <a className="nb-seg-btn" href={other.href} hrefLang={other.lang} lang={other.lang} aria-label={t.switch_language}>
              {LANG_NAME[other.lang]}
            </a>
            <button
              type="button"
              className="nb-seg-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.theme_to_light : t.theme_to_dark}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
          <button
            className="nb-hamburger"
            onClick={() => setMenuOpen(true)}
            aria-label={t.menu_open}
            style={{ marginInlineStart: 4 }}
          >
            <MenuIcon />
          </button>
        </div>
      </nav>

      {/* ── Mobile fullscreen overlay ────────────────────────────────────────────── */}
      {menuOpen && (
        <div role="dialog" aria-modal="true" aria-label={t.site_menu} style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          backgroundColor: 'var(--color-bg)',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <button
            onClick={() => setMenuOpen(false)}
            aria-label={t.menu_close}
            style={{
              position: 'absolute', top: 16, insetInlineEnd: 20,
              background: 'none', border: 'none', color: 'var(--color-text)',
              cursor: 'pointer', padding: 8, minHeight: 44, minWidth: 44,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <CloseIcon />
          </button>
          {navLinks.map(l => (
            <button key={l.id} className="mob-link" onClick={() => handleNav(l.id)}>
              {l.label}
            </button>
          ))}
          <button className="mob-link" onClick={() => handleNav('contact')} style={{ color: 'var(--color-text-dim)', fontSize: 16, marginTop: 8 }}>
            {content.nav_enroll}
          </button>
          <a className="mob-link" href={other.href} hrefLang={other.lang} lang={other.lang} style={{ color: 'var(--color-text-dim)', fontSize: 16, marginTop: 8, textDecoration: 'none' }}>{LANG_NAME[other.lang]}</a>
          <a className="mob-link" href={account.href} style={{ color: 'var(--color-gold)', fontSize: 16, marginTop: 8, textDecoration: 'none' }}>{account.label}</a>
        </div>
      )}
    </>
  )
}
