import { shortDate } from '../../lib/bloom'
import { localDateKey } from '../../lib/anchors'
import { PARTS, habitName } from '../../lib/thorns'

const dayBefore = key => {
  const [y, m, d] = String(key).split('-').map(Number)
  return localDateKey(new Date(y, m - 1, d - 1))
}

/* The day and the part of the day a thorn came, as the thorns page says it:
   "this evening", "last night", "yesterday morning", "dec 28 · night".
   Nothing is worked out but the day and the part. */
export function thornWhen(thorn, todayKey = localDateKey(new Date())) {
  const part = PARTS.includes(thorn?.slot) ? thorn.slot : null
  const day = thorn?.date_key || ''
  if (day && day === todayKey) {
    if (part === 'night') return new Date(thorn.created_at).getHours() < 5 ? 'last night' : 'tonight'
    return part ? `this ${part}` : 'today'
  }
  if (day && day === dayBefore(todayKey)) {
    if (part === 'night') return 'last night'
    return part ? `yesterday ${part}` : 'yesterday'
  }
  return [shortDate(day || thorn?.created_at), part].filter(Boolean).join(' · ')
}

// "expecting the worst · mind reading"
export const habitWords = thorn => (thorn?.habits || []).map(habitName).filter(Boolean).join(' · ')

// what the right side of a desktop is asked to open (lib/pageSide openPane):
// mode 'new' | 'open' | 'again' | 'edit' (screens/thorns/ThornPane)
export const thornPane = (mode = 'new', id = null) => ({ kind: 'thorn', mode, id })

// the address of one (an id, never a word of it)
export const THORNS_PATH = '/threads/thorns'
export const thornPath = id => `${THORNS_PATH}/${encodeURIComponent(id)}`
// the address is one thorn, opened (a full screen in ink, with no bar under it)
export const thornOpened = pathname => /^\/threads\/thorns\/(?!patterns$)[^/]+$/.test(pathname || '')
