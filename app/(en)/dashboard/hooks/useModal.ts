'use client'
import { useEffect, useRef } from 'react'
import { lockScroll } from '@/lib/scroll-lock'

/**
 * Shared modal behaviour for the dashboard's dialogs.
 *
 * Every modal was previously dismissable only by clicking its × or the
 * backdrop: Escape did nothing, and the page behind kept scrolling under the
 * overlay. This adds both, and returns the ARIA props the overlay needs so the
 * dialog is announced rather than read as an ordinary div.
 */
export function useModal(onClose: () => void) {
  // Callers usually pass a new arrow function each render; keeping it in a ref
  // means the lock is taken once when the dialog opens and released once when
  // it closes, instead of on every re-render.
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose }, [onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close.current()
      }
    }
    document.addEventListener('keydown', onKey)

    // Lock background scroll while the dialog is open (shared, counted lock).
    const release = lockScroll()

    return () => {
      document.removeEventListener('keydown', onKey)
      release()
    }
  }, [])
}

/** Spread onto the modal's overlay element. */
export const modalOverlayProps = {
  role: 'dialog',
  'aria-modal': true,
} as const
