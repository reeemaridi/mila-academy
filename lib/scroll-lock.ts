// One shared lock on page scrolling, for menus, dialogs and lightboxes.
//
// Each of those used to set document.body.style.overflow itself and put back
// whatever value it saw when it opened. With two open at once (a confirm box
// over a dialog, the mobile sidebar and a dialog) they closed in the "wrong"
// order and one put back the other's 'hidden', leaving the page stuck: it
// would no longer scroll until it was reloaded. Counting the locks fixes that:
// the page scrolls again only once every lock has been released.

let count = 0
let saved = ''

/** Stop the page scrolling. Call the returned function to release this lock (safe to call twice). */
export function lockScroll(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (count === 0) {
    saved = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  count++
  let released = false
  return () => {
    if (released) return
    released = true
    count = Math.max(0, count - 1)
    if (count === 0) document.body.style.overflow = saved === 'hidden' ? '' : saved
  }
}
