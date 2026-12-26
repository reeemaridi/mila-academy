'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionUser } from '@/lib/auth'
import { Card, Button } from './admin-ui'
import { toast } from './toast'

// Every account's profile picture. Staff (admins and coaches) have a photo of
// their own; a parent or student account uses the photo on their child's /
// their own student record, which is what shows on the student profile.
// Photos are private files served through /api/documents.

const CHANGED = 'mila-photo-changed'
const MAX_BYTES = 4 * 1024 * 1024

type Owner = { ownerType: 'user' | 'student'; ownerId: string }

function ownerFor(user: Pick<SessionUser, 'id' | 'role' | 'studentId'>): Owner | null {
  if (user.role === 'parent' || user.role === 'student') {
    return user.studentId ? { ownerType: 'student', ownerId: user.studentId } : null
  }
  return { ownerType: 'user', ownerId: user.id }
}

interface PhotoState { url: string | null; docId: string | null; uploadedBy: string | null }

/** The signed-in account's profile picture, kept up to date across the page. */
export function useMyPhoto(user: Pick<SessionUser, 'id' | 'role' | 'studentId'> | null): PhotoState & { reload: () => void } {
  const [state, setState] = useState<PhotoState>({ url: null, docId: null, uploadedBy: null })
  const [version, setVersion] = useState(0)
  const owner = user ? ownerFor(user) : null
  const key = owner ? `${owner.ownerType}:${owner.ownerId}` : ''

  useEffect(() => {
    const bump = () => setVersion(v => v + 1)
    window.addEventListener(CHANGED, bump)
    return () => window.removeEventListener(CHANGED, bump)
  }, [])

  useEffect(() => {
    if (!key) return
    const [ownerType, ownerId] = key.split(':')
    let cancelled = false
    fetch(`/api/documents?ownerType=${ownerType}&ownerId=${ownerId}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { data: [] }))
      .then(({ data }: { data: { id: string; doc_type: string; uploaded_by: string | null }[] }) => {
        if (cancelled) return
        const photo = (data ?? []).find(d => d.doc_type === 'photo')
        setState(photo
          // The id changes with every upload, so a new photo is never served from cache.
          ? { url: `/api/documents/${photo.id}/file`, docId: photo.id, uploadedBy: photo.uploaded_by }
          : { url: null, docId: null, uploadedBy: null })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [key, version])

  const reload = useCallback(() => window.dispatchEvent(new Event(CHANGED)), [])
  return { ...state, reload }
}

/** A round picture, or the person's initials when there is none. */
export function Avatar({ url, name, size = 38 }: { url: string | null; name: string; size?: number }) {
  const initials = name.split(' ').map(w => w[0] ?? '').join('').toUpperCase().slice(0, 2)
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
      backgroundColor: 'rgba(245,197,24,0.15)', border: '1.5px solid rgba(245,197,24,0.4)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--accent-gold)', fontWeight: 700, fontSize: Math.round(size / 2.9),
    }}>
      {url
        // eslint-disable-next-line @next/next/no-img-element -- private, cookie-authenticated photo
        ? <img src={url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initials}
    </div>
  )
}

/** The "Profile picture" card on My Account: upload, change or remove. */
export function ProfilePhotoCard({ user }: { user: SessionUser }) {
  const photo = useMyPhoto(user)
  const owner = ownerFor(user)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const family = user.role === 'parent' || user.role === 'student'
  const canRemove = !!photo.docId && (user.role === 'admin' || photo.uploadedBy === user.id)

  async function upload(file: File) {
    if (!owner) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast('Choose a JPG, PNG or WebP picture', 'error'); return }
    if (file.size > MAX_BYTES) { toast('That picture is too large (max 4 MB)', 'error'); return }
    setBusy(true)
    try {
      const form = new FormData()
      form.set('file', file)
      form.set('ownerType', owner.ownerType)
      form.set('ownerId', owner.ownerId)
      form.set('docType', 'photo')
      form.set('label', 'Profile picture')
      const res = await fetch('/api/documents', { method: 'POST', body: form })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error ?? `Upload failed (${res.status})`)
      photo.reload()
      toast('Profile picture saved', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed', 'error')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  async function remove() {
    if (!photo.docId || !window.confirm('Remove your profile picture?')) return
    setBusy(true)
    try {
      const res = await fetch(`/api/documents/${photo.docId}`, { method: 'DELETE' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body?.error ?? `Could not remove it (${res.status})`)
      photo.reload()
      toast('Profile picture removed', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove it', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!owner) return null
  return (
    <Card style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        <Avatar url={photo.url} name={user.name} size={84} />
        <div style={{ flex: 1, minWidth: 180 }}>
          <h2 style={{ color: 'var(--text-primary)', fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>
            {family ? 'Player photo' : 'Profile picture'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: '0 0 12px', lineHeight: 1.5 }}>
            {family
              ? 'Shown on the player profile to the family, coaches and the academy. JPG, PNG or WebP, up to 4 MB.'
              : 'Shown on your account. JPG, PNG or WebP, up to 4 MB.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={() => input.current?.click()} disabled={busy}>
              {busy ? 'Saving…' : photo.url ? 'Change picture' : 'Upload picture'}
            </Button>
            {canRemove && <Button variant="secondary" onClick={remove} disabled={busy}>Remove</Button>}
          </div>
          <input
            ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) upload(f) }}
          />
        </div>
      </div>
    </Card>
  )
}
