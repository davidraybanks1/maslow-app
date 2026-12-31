/**
 * Made-up sample data and a stand-in for the server, for browser tests that
 * need the app to look lived in. Nothing here is anyone's: every word, name
 * and number is invented. Time is fixed (see NOW) so a picture taken twice
 * is the same picture.
 */

export const NOW = new Date(2026, 11, 29, 9, 14, 0) // tuesday, december 29, 9:14am, wherever the test runs
export const UID = '00000000-0000-4000-8000-000000000001'

const pad = n => String(n).padStart(2, '0')
const key = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`
export const ago = n => key(new Date(NOW.getTime() - n * 86400000))
export const at = (h, m, dk = ago(0)) => new Date(`${dk}T${pad(h)}:${pad(m)}:00`).toISOString()
export const TODAY = ago(0)

const CANVAS = { movement: 'nourishment', nutrition: 'nourishment', rest: 'nourishment', reflection: 'appreciation', beauty: 'exploration', play: 'appreciation', dwelling: 'survival', money: 'survival' }
const P = (id, need, label, more = {}) => ({ id, user_id: UID, label, need_id: need, kind: 'check', config: { target: 1 }, created_at: at(6, 0, ago(60)), archived_at: null, reminder_on: false, reminder_time: null, reminder_offered_at: null, ...more })
const PRACTICES = [
  P('p1', 'movement', 'Take the stairs'), P('p1b', 'movement', 'A short run'),
  P('p2', 'nutrition', 'Cook a meal'), P('p2b', 'nutrition', 'A full water bottle'),
  P('p3', 'rest', 'Lights out by eleven'), P('p3b', 'rest', 'A nap'),
  P('p4', 'reflection', 'One journal entry'), P('p4b', 'reflection', 'Quiet', { kind: 'timed', config: { minutes: 12, timer: 'off' } }),
  P('p5', 'beauty', 'Look at the sky'), P('p5b', 'beauty', 'Time outside'), P('p5c', 'beauty', 'Read a chapter'),
  P('p6', 'play', 'Call a friend'), P('p6b', 'play', 'Play an actual game'),
  P('p7', 'dwelling', 'Make the bed'), P('p8', 'money', 'Check accounts'),
]
export const jbase = { slot: 'morning', state: null, favorite: false, revisit: false, quoted_text: null, quoted_date: null, image_url: null, shape: null, need_id: null, custom: null, mood_band: null, mood_feeling: null, kind: null, on_today: false, link_url: null, link_title: null, overlay: null, user_id: UID }
export const PICTURE = 'https://pictures.example.test/field.svg'
const PICTURE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="230" fill="#b9d2e6"/><rect y="230" width="600" height="170" fill="#4f7d46"/></svg>'

function rows() {
  const checkins = []
  const moods = []
  const check = (d, p, h = 9) => checkins.push({ id: `c-${d}-${p.id}`, user_id: UID, date_key: ago(d), need_id: p.need_id, practice_text: p.label, practice_id: p.id, mode: CANVAS[p.need_id], completed_at: at(h, 0, ago(d)), count: 1, detail: p.kind === 'timed' ? { minutes: 12 } : null, created_at: at(h, 0, ago(d)) })
  // today: five done
  for (const id of ['p1', 'p3', 'p5', 'p6', 'p7']) check(0, PRACTICES.find(p => p.id === id), 8)
  const bands = ['good', 'good', 'mid', 'good', 'bad', 'mid', 'good']
  const feel = { good: 'calm', mid: 'steady', bad: 'small' }
  for (let d = 48; d >= 1; d--) {
    if (d === 3) continue // a day with nothing
    PRACTICES.filter((p, i) => (i * 7 + d * 3) % 5 < (d % 4 === 0 ? 1 : 3)).slice(0, 4 + (d % 6)).forEach(p => check(d, p))
    const slots = d % 3 === 0 ? ['morning', 'evening'] : d % 3 === 1 ? ['morning', 'midday', 'evening'] : ['evening']
    slots.forEach((slot, i) => { const b = bands[(d + i * 2) % bands.length]; moods.push({ id: `m-${d}-${slot}`, user_id: UID, date_key: ago(d), prompt_time: slot, mood: b, note: null, feeling: (d + i) % 2 ? feel[b] : null, created_at: at(8 + i * 5, 0, ago(d)) }) })
  }
  moods.push({ id: 'm-0-morning', user_id: UID, date_key: TODAY, prompt_time: 'morning', mood: 'good', note: null, feeling: 'calm', created_at: at(8, 30) })
  const j = (id, d, h, more) => ({ ...jbase, id, date_key: ago(d), created_at: at(h, 10, ago(d)), ...more })
  const journal = [
    // your day
    j('t-1', 0, 7, { entry: 'up before the alarm. the street was still blue.', mood_band: 'good', mood_feeling: 'calm' }),
    j('t-2', 0, 8, { entry: 'said no to one thing and nobody minded.', custom: 'kids' }),
    // on today's wall: one of each kind
    j('b-entry', 1, 8, { kind: 'entry', entry: 'call your brother. he always picks up.', on_today: true, tile_bg: 'pink' }),
    j('b-quote', 2, 8, { kind: 'quote', entry: 'the morning does not need you to win it. it only needs you to be there.', on_today: true }),
    j('b-photo', 2, 9, { kind: 'photo', entry: '', image_url: PICTURE, image_w: 600, image_h: 400, on_today: true }),
    j('b-link', 3, 9, { kind: 'link', entry: 'read this twice.', link_url: 'https://slowpaper.example/essays/slow-mornings', link_title: 'the case for slow mornings', quoted_text: 'slower is not the same as behind.', on_today: true, need_id: 'rest' }),
    j('b-link2', 3, 10, { kind: 'link', entry: '', link_url: 'https://goodexits.example/leaving', link_title: 'how to leave a party early and well', on_today: true }),
    j('b-sound', 4, 9, { kind: 'sound', entry: 'the kettle, the radio, the door.', audio_path: `${UID}/made-up.m4a`, audio_ms: 14000, audio_peaks: Array.from({ length: 48 }, (_, i) => 20 + ((i * 37) % 70)), on_today: true }),
    j('b-blue', 4, 10, { kind: 'entry', entry: 'you can be tired and still be doing well.', on_today: true, tile_bg: 'blue' }),
    j('b-gold', 5, 9, { kind: 'entry', entry: 'sing in the car.', on_today: true, tile_bg: 'gold' }),
    j('b-quote2', 5, 10, { kind: 'quote', entry: 'begin where you are.', on_today: true, need_id: 'reflection' }),
    j('b-anchor', 6, 9, { kind: 'entry', entry: 'an anchor to read each day.', anchor: true, on_today: true }),
    // older days
    j('o-1', 5, 8, { entry: 'a slow morning. coffee on the step and nowhere to be.', mood_band: 'good', mood_feeling: 'calm', need_id: 'rest' }),
    j('o-2', 5, 19, { slot: 'evening', entry: 'the walk home took twice as long and it was worth it.', mood_band: 'mid', mood_feeling: 'steady', custom: 'walking' }),
    j('o-3', 9, 8, { entry: 'the meeting ran over and i let it. wrote the list afterwards instead of during.', mood_band: 'mid', custom: 'kids' }),
    j('o-4', 12, 8, { entry: 'the light came in sideways and nobody needed anything for eleven minutes.', mood_band: 'good', mood_feeling: 'calm', custom: 'kids' }),
    j('o-5', 16, 8, { entry: 'opened the envelope. it was smaller than the week i spent not opening it.', mood_band: 'bad', mood_feeling: 'small', need_id: 'money' }),
    j('o-6', 21, 8, { entry: 'soup, bath, the short book. in bed by ten and glad about it.', mood_band: 'good', custom: 'kids' }),
    j('o-7', 40, 8, { entry: 'a long walk by the water, and nothing else planned.', mood_band: 'good', mood_feeling: 'calm', custom: 'walking' }),
    j('o-8', 81, 8, { entry: 'ran slower and further. the hill was the same hill.', mood_band: 'mid', custom: 'walking' }),
  ]
  // an answer under an older entry
  journal.push(j('a-1', 2, 20, { entry: 'i remember the walk more than the meeting.', continues_id: 'o-3', custom: 'kids' }))
  return { checkins, moods, journal }
}

/* The app's saved state, as it is after a sign-in on this phone. */
export function sampleState() {
  const { checkins, moods } = rows()
  const byDay = {}
  for (const c of checkins) (byDay[c.date_key] = byDay[c.date_key] || []).push({ id: c.id, need_id: c.need_id, practice_text: c.practice_text, practice_id: c.practice_id, mode: c.mode, completed_at: c.completed_at, count: c.count, detail: c.detail })
  const seen = at(7, 0, ago(60))
  return { _version: 2, onboarded: true, onboardedAt: ago(60), userId: UID, email: 't@example.test', profile: { name: 'Dana' }, canvas: CANVAS, customNeeds: [], practices: {}, practicesDB: PRACTICES, checkins: byDay, moods, noteDeck: [], tourSeenAt: seen, remindersEnabled: false, notifPrimedAt: seen }
}

/* A route handler that answers what the app asks of Supabase from the rows
   above: reads only (anything written is accepted and forgotten). */
/* (phase 50) more: what one test adds to the sample, the phone comparison
   never: { journal: [rows], practices: [rows], drop: [journal ids left out],
   write: ({ table, method, search, body }) => { status, body } | null }: a
   test can count what is written, and answer it (a failure, say). */
export function sampleServer(more = {}) {
  const t0 = sampleTables()
  const t = {
    ...t0,
    journal: [...t0.journal.filter(r => !(more.drop || []).includes(r.id)), ...(more.journal || [])],
    practices: [...t0.practices, ...(more.practices || [])],
    // (phase 52) user: columns one test adds to the account's own row
    users: more.user ? t0.users.map(u => ({ ...u, ...more.user })) : t0.users,
    // (the very arrays a test hands in: what its `write` adds to them is
    // there for the next read)
    thorns: more.thorns || [],
    beliefs: more.beliefs || [],
  }
  return sampleAnswers(t, more.write || null)
}
// a made-up practice, for a test's own
export const prow = (...a) => P(...a)
// a made-up journal row, for a test's own
export const jrow = (id, d, h, more) => ({ ...jbase, id, date_key: ago(d), created_at: at(h, 10, ago(d)), ...more })

function sampleTables() {
  return { ...rows(), practices: PRACTICES, custom_tags: [{ id: 'tag-1', user_id: UID, label: 'kids', created_at: at(7, 0, ago(50)) }, { id: 'tag-2', user_id: UID, label: 'walking', created_at: at(7, 0, ago(49)) }], users: [{ id: UID, email: 't@example.test', name: 'Dana', onboarded: true, onboarded_at: ago(60), canvas: CANVAS, custom_needs: [], practices: {}, reminders_enabled: false, tour_seen_at: at(7, 0, ago(60)), notif_primed_at: at(7, 0, ago(60)), mandala: {} }] }
}
function sampleAnswers(t, write) {
  const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' }, body: body == null ? '' : JSON.stringify(body) })
  return async r => {
    const req = r.request()
    const url = new URL(req.url())
    if (url.hostname === 'pictures.example.test') return r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: PICTURE_SVG })
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (!url.pathname.startsWith('/rest/v1/')) return r.abort()
    const table = url.pathname.split('/rest/v1/')[1]
    const all = t[table] || []
    if (req.method() !== 'GET') {
      const said = write ? await write({ table, method: req.method(), search: url.search, body: req.postData() || '' }) : null
      return said ? json(r, said.status, said.body ?? null) : json(r, 204, null)
    }
    const skip = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
    const filters = [...url.searchParams].filter(([k]) => !skip.includes(k))
    const cmp = (a, b) => (a === b ? 0 : a < b ? -1 : 1)
    const match = row => filters.every(([k, v]) => {
      if (v.startsWith('eq.')) return String(row[k]) === v.slice(3)
      if (v.startsWith('neq.')) return String(row[k]) !== v.slice(4)
      if (v === 'is.null') return row[k] == null
      if (v === 'not.is.null') return row[k] != null
      if (v === 'is.true') return row[k] === true
      if (v === 'is.false') return row[k] === false
      if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(row[k]))
      if (v.startsWith('gte.')) return cmp(String(row[k]), v.slice(4)) >= 0
      if (v.startsWith('lte.')) return cmp(String(row[k]), v.slice(4)) <= 0
      if (v.startsWith('gt.')) return cmp(String(row[k]), v.slice(3)) > 0
      if (v.startsWith('lt.')) return cmp(String(row[k]), v.slice(3)) < 0
      return true
    })
    let out = all.filter(match)
    const order = (url.searchParams.get('order') || '').split(',').filter(Boolean).map(o => o.split('.'))
    for (const [col, dir] of order.reverse()) out = [...out].sort((a, b) => cmp(a[col], b[col]) * (dir === 'desc' ? -1 : 1))
    const off = Number(url.searchParams.get('offset') || 0)
    const lim = url.searchParams.get('limit')
    out = out.slice(off, lim == null ? undefined : off + Number(lim))
    if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) return out[0] ? json(r, 200, out[0]) : json(r, 406, { code: 'PGRST116', message: 'no rows', details: '', hint: '' })
    return json(r, 200, out)
  }
}

/* A page of the app with the sample data in it, the clock fixed at NOW, the
   same "random" numbers every time and a phone's safe areas.
     browser  a launched browser
     baseURL  where the app is served
     width, height  the screen
     insets   false: a browser's (none) */
//   more     (phase 50) what this test adds to the sample (sampleServer),
//            and state: s => s, a change to the saved state
export async function samplePage(browser, baseURL, { width = 393, height = 852, insets = true, timezoneId = 'America/Chicago', reducedMotion = 'reduce', context: shared = null, more = null, scale = 1 } = {}) {
  const context = shared || await browser.newContext({ baseURL, viewport: { width, height }, deviceScaleFactor: scale, reducedMotion, timezoneId, locale: 'en-US' })
  const page = await context.newPage()
  await page.clock.setFixedTime(NOW)
  await page.addInitScript(([state, top, bottom]) => {
    localStorage.setItem('maslow_state', state)
    localStorage.setItem('maslow_last_ritual', new Date().toDateString())
    // the same numbers each time, so anything shuffled is shuffled the same way
    let seed = 49
    Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
    const apply = () => {
      const el = document.documentElement
      if (!el) return false
      el.style.setProperty('--safe-top', top + 'px')
      el.style.setProperty('--safe-bottom', bottom + 'px')
      return true
    }
    if (!apply()) { const mo = new MutationObserver(() => { if (apply()) mo.disconnect() }); mo.observe(document, { childList: true }) }
  }, [JSON.stringify(more?.state ? more.state(sampleState()) : sampleState()), insets ? 59 : 0, insets ? 34 : 0])
  await page.route(/supabase\.co|pictures\.example\.test/, sampleServer(more || {}))
  return page
}
