// The academy runs on Lebanon time. new Date().toISOString() gives the UTC
// date, which is still "yesterday" between midnight and 02:00/03:00 in Beirut,
// so a sheet taken then was filed under the wrong day.
export const ACADEMY_TIME_ZONE = 'Asia/Beirut'

/** Today's date in Lebanon, as YYYY-MM-DD. */
export function todayInLebanon(now: Date = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: ACADEMY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map(x => [x.type, x.value])
  )
  return `${p.year}-${p.month}-${p.day}`
}
