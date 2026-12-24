/**
 * Two kinds of card, and they are never dressed the same.
 *
 * A FINDING has come down the ladder and survived a correction for everything
 * it was compared against. An OBSERVATION is a count — it cannot be wrong
 * because it claims nothing beyond arithmetic.
 *
 * The old generator mixed them: getNeedMoodLinks ran ~10 uncorrected
 * comparisons with no control for how full the day was, which is how a card
 * reading "on days you log beauty, the next morning feels good 3.8x more
 * often" reached the screen. Beauty days average 7.0 needs met against 4.5 on
 * skip days; hold that constant and the odds ratio is 1.10, p = 0.95. Nothing.
 *
 * So: findings come only from the ladder, observations only from counts, and
 * neither is ever phrased as a multiplier — "82% against 52%" is the same fact
 * and much harder to oversell.
 *
 * Wording rule (Bloom Scroll): every line DESCRIBES a pattern in the person's
 * own data. Nothing states or implies a cause ("because", "helps", "puts you
 * at", "makes"), gives advice, reads as a diagnosis, ranks the person, or says
 * the app changes how they feel. Each card carries "a pattern, not a cause".
 *
 * Minimum sample: nothing is said until there are MIN_DAYS days with a
 * check-in, and each observation has its own floor on top of that. Below it,
 * the list is empty: say nothing rather than guess.
 */

export const MIN_DAYS = 14
export const NOTE = 'a pattern, not a cause'

import { walkLadder, oneIn } from './ladder'
import { modeWord } from './constants'

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
const SLOTS = [['morning', 'mornings'], ['midday', 'middays'], ['evening', 'evenings']]

function moodPanel(moods) {
  const byDay = new Map()
  for (const m of moods || []) {
    if (!m?.date_key) continue
    let r = byDay.get(m.date_key)
    if (!r) byDay.set(m.date_key, (r = { good: 0, rows: 0 }))
    r.rows++
    if (m.mood === 'good') r.good++
  }
  return [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, r]) => ({ day, ...r }))
}

function longestRun(seq, pred) {
  let best = 0, run = 0
  for (const x of seq) { if (pred(x)) { run++; best = Math.max(best, run) } else run = 0 }
  return best
}

// "32 days against 8. a split this wide turns up by chance about 1 time in 217."
function chanceLine(node) {
  const odds = oneIn(node.p)
  const base = `${node.days} days against ${node.off}.`
  return odds.startsWith('never')
    ? `${base} a split this wide would rarely turn up by chance.`
    : `${base} a split this wide turns up by chance about ${odds.replace(' day in ', ' time in ')}.`
}

/** Findings: only what the ladder was willing to call significant. */
function findings(ladder) {
  const out = []
  walkLadder(ladder || [], node => {
    if (node.tier !== 'significant') return
    // "on days you did something for movement" / "on days you did a walk"
    // (a mode's node is named by its key: said as the mode's word)
    const did = node.kind === 'practice' ? `did ${node.name}` : `did something for ${node.kind === 'mode' ? modeWord(node.name) : node.name}`
    out.push({
      id: `finding-${node.kind}-${node.name}`,
      kind: 'finding',
      text: `on days you ${did}, ${node.hi}% of your check-ins were good. on days you didn't, ${node.lo}%.`,
      // the same fact, split for the page: the stat is set large, the rest runs under it
      stat: `${node.hi}%`,
      rest: `of your check-ins were good on days you ${did}. on days you didn't, ${node.lo}%.`,
      basis: chanceLine(node),
      weight: 100 - Math.abs(node.gap || 0),
    })
  })
  return out
}

/** Observations: arithmetic, and nothing beyond it. */
function observations({ moods, checkins, canvas }) {
  const out = []
  const panel = moodPanel(moods)
  const rows = (moods || []).length
  if (!panel.length || rows < 30) return out

  const good = (moods || []).filter(m => m.mood === 'good').length
  const bad = (moods || []).filter(m => m.mood === 'bad').length

  // the day climbs, or it doesn't
  const slots = SLOTS.map(([slot, plural]) => {
    const ms = (moods || []).filter(m => m.prompt_time === slot)
    return { slot, plural, n: ms.length, pct: pct(ms.filter(m => m.mood === 'good').length, ms.length) }
  }).filter(s => s.n >= 12)
  if (slots.length === 3 && slots[2].pct - slots[0].pct >= 12) {
    out.push({
      id: 'obs-daypart', kind: 'obs', weight: 20,
      text: `your check-ins were good more often later in the day: ${slots[0].plural} ${slots[0].pct}%, ${slots[1].plural} ${slots[1].pct}%, ${slots[2].plural} ${slots[2].pct}%.`,
      stat: `${slots[0].pct} to ${slots[2].pct}%`,
      rest: 'of check-ins were good, from morning to evening.',
      basis: `${rows} check-ins, sorted by the slot they came from`,
    })
  }

  // how much of the bloom is worth filling, and where it stops paying
  const sized = panel.map(d => ({ ...d, met: new Set((checkins[d.day] || []).map(e => e.need_id).filter(Boolean)).size }))
  const total = Object.keys(canvas || {}).filter(k => canvas[k]).length
  if (total >= 6 && sized.length >= 40) {
    const at = k => {
      const g = sized.filter(d => d.met >= k)
      return { pct: pct(g.reduce((s, d) => s + d.good, 0), g.reduce((s, d) => s + d.rows, 0)), days: g.length }
    }
    let knee = null
    for (let k = 3; k <= total - 1; k++) {
      const a = at(k), b = at(k + 1)
      if (a.days >= 12 && b.days >= 12 && b.pct - a.pct <= 1 && a.pct - at(k - 1).pct >= 5) { knee = { k, ...a }; break }
    }
    if (knee) out.push({
      id: 'obs-knee', kind: 'obs', weight: 22,
      text: `on days you met ${knee.k} or more needs, ${knee.pct}% of your check-ins were good. days with ${knee.k + 1} or more looked about the same.`,
      stat: `${knee.pct}%`,
      rest: `of your check-ins were good on days you met ${knee.k} or more needs. days with ${knee.k + 1} or more looked about the same.`,
      basis: `${knee.days} of ${sized.length} logged days reached it`,
    })
  }

  // hard days, and how hard they actually are: said from the other side, so
  // the card does not lead with the bad ones
  if (bad > 0 && bad / rows <= 0.08) out.push({
    id: 'obs-bad-rare', kind: 'obs', weight: 5,
    text: `${rows - bad} of ${rows} check-ins were good or fine. ${bad} ${bad === 1 ? 'was' : 'were'} bad.`,
    stat: `${rows - bad} of ${rows}`,
    rest: `check-ins were good or fine. ${bad} ${bad === 1 ? 'was' : 'were'} bad.`,
    basis: `${pct(good, rows)}% good, ${pct(rows - good - bad, rows)}% fine, ${pct(bad, rows)}% bad`,
  })

  // the floor, which is the number that actually frightens people
  const flatDays = panel.filter(d => d.good === 0).length
  if (flatDays > 0) {
    const worst = longestRun(panel, d => d.good === 0)
    const best = longestRun(panel, d => d.good === d.rows)
    out.push({
      id: 'obs-floor', kind: 'obs', weight: 24,
      text: `${flatDays} day${flatDays === 1 ? '' : 's'} had no good check-in. the longest run of those was ${worst} day${worst === 1 ? '' : 's'} in a row.`,
      stat: `${flatDays} day${flatDays === 1 ? '' : 's'}`,
      rest: `had no good check-in. the longest run of those was ${worst} day${worst === 1 ? '' : 's'} in a row.`,
      basis: `${panel.length} logged days · longest all-good stretch was ${best}`,
    })
  }

  return out
}

/** Days with at least one mood check-in. */
export function checkinDays(moods) {
  return new Set((moods || []).map(m => m?.date_key).filter(Boolean)).size
}

/**
 * Per need: on the days the person did something for it (and checked in), how
 * many days had no bad check-in. A count over their own days, nothing more.
 * Needs at least NEED_MIN such days; the need with the most days goes first.
 */
export const NEED_MIN = 6
export function needObservations({ moods, checkins, canvas, needName = id => id, words = { good: 'good', mid: 'fine' } }) {
  const byDay = new Map()
  for (const m of moods || []) {
    if (!m?.date_key) continue
    const r = byDay.get(m.date_key) || { bad: 0, n: 0 }
    r.n++
    if (m.mood === 'bad') r.bad++
    byDay.set(m.date_key, r)
  }
  const out = []
  for (const id of Object.keys(canvas || {}).filter(k => canvas[k])) {
    const days = [...byDay.keys()].filter(dk => (checkins?.[dk] || []).some(e => e.need_id === id))
    if (days.length < NEED_MIN) continue
    const calm = days.filter(dk => byDay.get(dk).bad === 0).length
    out.push({
      id: `obs-need-${id}`, kind: 'obs', weight: 10 + (days.length - calm) / days.length,
      need: id,
      stat: `${calm} of ${days.length}`,
      rest: `days you did something for ${needName(id)}, you checked in ${words.good} or ${words.mid} all day.`,
      text: `on ${calm} of the ${days.length} days you did something for ${needName(id)}, you checked in ${words.good} or ${words.mid} all day.`,
      basis: `from ${days.length} ${needName(id)} days and ${days.reduce((s, dk) => s + byDay.get(dk).n, 0)} check-ins`,
    })
  }
  return out.sort((a, b) => a.weight - b.weight)
}

/**
 * @returns [{ id, kind: 'finding' | 'obs', text, basis, stat?, rest? }] — findings first.
 * Empty until there are MIN_DAYS days with a check-in.
 * counts: more observations worked out elsewhere (the Data screen's two
 * counts of the nine, dataBloom.nineCounts); they wait for MIN_DAYS too.
 */
export function buildInsights({ ladder, moods, checkins, canvas, needName, words, counts = [] }) {
  if (checkinDays(moods) < MIN_DAYS) return []
  const f = findings(ladder)
  const o = [...needObservations({ moods, checkins, canvas, needName, words }).slice(0, 2), ...observations({ moods, checkins, canvas }), ...counts]
  const rank = x => (x.kind === 'finding' ? 0 : 1)
  return [...f, ...o].sort((a, b) => rank(a) - rank(b) || a.weight - b.weight)
}

export const INSIGHT_KIND = {
  finding: { label: 'finding', note: 'survived a correction for everything it was compared against' },
  obs: { label: 'observation', note: 'a count. it claims nothing beyond arithmetic' },
}
