import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { useState } from 'react'

vi.mock('../../src/lib/store', () => ({
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: vi.fn(() => Promise.resolve({ error: null })),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  updateNoteDeckCard: vi.fn(() => Promise.resolve({ data: null, error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const { shuffleWall, seededRandom, packWall, wallHoles, wallOverlaps } = await import('../../src/lib/scrollWall')
const { createWallSeed, AWAY_MS } = await import('../../src/lib/wallSeed')
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')

afterEach(cleanup)

const J = (id, row = {}) => ({ type: 'journal', id, row: { id, entry: '', ...row } })
const cards = n => Array.from({ length: n }, (_, i) => J(`c${i}`, { entry: `card ${i}` }))
const ids = list => list.map(x => x.id)

describe('shuffleWall: a pure, seeded order', () => {
  it('the same seed gives the same order', () => {
    expect(ids(shuffleWall(cards(12), 42))).toEqual(ids(shuffleWall(cards(12), 42)))
    expect(seededRandom(7)()).toBe(seededRandom(7)())
  })
  it('different seeds give different orders for ten or more cards', () => {
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(s => ids(shuffleWall(cards(10), s)).join()))
    expect(orders.size).toBe(8)
    expect(ids(shuffleWall(cards(10), 1))).not.toEqual(ids(cards(10)))
  })
  it('keeps every card, once', () => {
    expect(ids(shuffleWall(cards(15), 9)).sort()).toEqual(ids(cards(15)).sort())
  })
  it('does not change its input', () => {
    const list = cards(10)
    const copy = JSON.parse(JSON.stringify(list))
    shuffleWall(list, 3, ['c4'])
    expect(list).toEqual(copy)
  })
  it('an empty list and one card work', () => {
    expect(shuffleWall([], 5)).toEqual([])
    expect(ids(shuffleWall(cards(1), 5))).toEqual(['c0'])
    expect(shuffleWall(undefined, 5)).toEqual([])
  })
  it('does not depend on the order the cards arrive in', () => {
    expect(ids(shuffleWall([...cards(12)].reverse(), 11))).toEqual(ids(shuffleWall(cards(12), 11)))
  })
  it('cards taken away or a saved edit leave the rest in the same order', () => {
    const all = ids(shuffleWall(cards(12), 21))
    const some = cards(12).filter((_, i) => i % 3)
    expect(ids(shuffleWall(some, 21))).toEqual(all.filter(id => ids(some).includes(id)))
    const edited = cards(12).map(c => (c.id === 'c5' ? J('c5', { entry: 'changed', need_id: 'rest' }) : c))
    expect(ids(shuffleWall(edited, 21))).toEqual(all)
  })
  it('cards just added come first, newest first; then the shuffle', () => {
    const list = cards(10)
    const order = ids(shuffleWall(list, 8, ['c7', 'c2', 'gone']))
    expect(order.slice(0, 2)).toEqual(['c7', 'c2'])
    expect(order.slice(2)).toEqual(ids(shuffleWall(list, 8)).filter(id => id !== 'c7' && id !== 'c2'))
  })
})

describe('the seed: in memory, new on a cold start or after ten minutes away', () => {
  const keeper = () => {
    let t = 0, r = 0
    const k = createWallSeed({ now: () => t, random: () => (r = (r + 0.137) % 1) })
    return { k, wait: ms => { t += ms } }
  }
  it('a cold start makes a seed; two cold starts, two seeds', () => {
    expect(keeper().k.get().seed).not.toBe(createWallSeed({ random: () => 0.5 }).get().seed)
  })
  it('a new seed after ten minutes or more away', () => {
    const { k, wait } = keeper()
    const s = k.get().seed
    k.away(); wait(AWAY_MS); k.back()
    expect(k.get().seed).not.toBe(s)
  })
  it('none after a shorter time away', () => {
    const { k, wait } = keeper()
    const s = k.get().seed
    k.away(); wait(AWAY_MS - 1); k.back()
    expect(k.get().seed).toBe(s)
  })
  it('the phone’s two signals (pause and hidden, resume and visible) count once, from the first', () => {
    const { k, wait } = keeper()
    const s = k.get().seed
    k.away(); wait(6 * 60 * 1000); k.away(); wait(5 * 60 * 1000); k.back(); k.back()
    expect(k.get().seed).not.toBe(s) // 11 minutes from the first "away"
    const s2 = k.get().seed
    k.back() // a "back" with no "away" before it changes nothing
    expect(k.get().seed).toBe(s2)
  })
  it('a just-added card is first until the next new seed', () => {
    const { k, wait } = keeper()
    k.added('a'); k.added('b')
    expect(k.get().first).toEqual(['b', 'a'])
    k.away(); wait(60 * 1000); k.back()
    expect(k.get().first).toEqual(['b', 'a'])
    k.away(); wait(AWAY_MS); k.back()
    expect(k.get().first).toEqual([])
  })
})

describe('Today’s wall in the fresh order', () => {
  const ROWS = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, kind: 'entry', entry: `thing ${i}`, on_today: true, created_at: `2026-12-${10 + i}T08:00:00Z` }))
  const DECK = [{ id: 'n1', text: 'take up space.' }]
  const order = { seed: 1234, first: [] }
  const cardsShown = () => [...document.querySelectorAll('[data-wall-id]')].map(el => el.dataset.wallId)
  const placed = () => [...document.querySelectorAll('[data-wall-id]')]
    .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top) || parseFloat(a.style.left) - parseFloat(b.style.left))
  function Wall({ o = order, rows = ROWS }) {
    const [edit, setEdit] = useState(false)
    return <KeptForToday rows={rows} deck={DECK} onToggle={() => {}} scroll userId="u" editMode={edit} onEditMode={setEdit} order={o} more={<a href="/x">more by need →</a>} />
  }
  // (the deck's notes are no longer on the wall: phase 26)
  const seeded = ids(shuffleWall(ROWS.map(r => ({ id: r.id })), 1234))
  // the seed's order as the packer lays it: it may take a card a little early
  // to close a gap (scrollWall's look-ahead), so the order to hold is the one
  // the wall draws
  let expected
  beforeAll(() => { render(<Wall />); expected = cardsShown(); cleanup() })

  it('the cards in the seed’s order; edit closes the first row', () => {
    render(<Wall />)
    expect([...cardsShown()].sort()).toEqual([...seeded].sort())
    expect(cardsShown()[0]).toBe(seeded[0])
    // no card more than a couple of places from where the seed put it
    for (const id of seeded) expect(Math.abs(cardsShown().indexOf(id) - seeded.indexOf(id))).toBeLessThanOrEqual(2)
    const squares = [...document.querySelectorAll('[data-wall="before"] > button')]
    expect(squares.map(b => b.getAttribute('aria-label') || b.textContent)).toEqual(['edit'])
    // the edit square: the top row, to the right of every card in it, and
    // not part of the shuffle (the same place under another seed)
    const sq = squares[0]
    expect(sq.style.top).toBe('0px')
    const firstRow = placed().filter(el => parseFloat(el.style.top) === 0)
    expect(parseFloat(firstRow[0].style.left)).toBe(0)
    for (const el of firstRow) expect(parseFloat(el.style.left)).toBeLessThan(parseFloat(sq.style.left))
    const left = sq.style.left
    cleanup()
    render(<Wall o={{ seed: 99, first: [] }} />)
    const again = document.querySelector('[data-wall="before"] > button')
    expect([again.style.left, again.style.top]).toEqual([left, '0px'])
  })
  it('a just-added card is first, at the left of the first row', () => {
    render(<Wall o={{ seed: 1234, first: ['r3'] }} />)
    expect(cardsShown()[0]).toBe('r3')
    const tops = placed().map(el => [el.dataset.wallId, parseFloat(el.style.top), parseFloat(el.style.left)])
    expect(tops.find(t => t[0] === 'r3').slice(1)).toEqual([0, 0])
  })
  it('the order holds through edit mode, and opening and closing a card', () => {
    render(<Wall />)
    expect(cardsShown()).toEqual(expected)
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    expect(cardsShown()).toEqual(expected)
    fireEvent.click(screen.getByRole('button', { name: 'done' }))
    fireEvent.click(document.querySelector('[data-wall-id="r4"] button'))
    expect(cardsShown()).toEqual(expected)
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'close ✕' }))
    expect(cardsShown()).toEqual(expected)
  })
  it('holds after a saved edit, a deletion, and a tab switch (the wall drawn again, same seed)', () => {
    const { rerender, unmount } = render(<Wall />)
    rerender(<Wall rows={ROWS.map(r => (r.id === 'r6' ? { ...r, entry: 'changed', created_at: '2026-12-30T08:00:00Z' } : r))} />)
    expect(cardsShown()).toEqual(expected)
    // a deletion: the order going into the packer is the same less that card
    // (shuffleWall, above); the packer may then place the cards after it a
    // little differently as it fills the space, as it always has
    rerender(<Wall rows={ROWS.filter(r => r.id !== 'r2')} />)
    expect([...cardsShown()].sort()).toEqual(expected.filter(id => id !== 'r2').sort())
    unmount()
    render(<Wall />)
    expect(cardsShown()).toEqual(expected)
  })
  it('threads keeps its own order (no order given)', () => {
    render(<KeptForToday rows={ROWS} deck={[]} onToggle={() => {}} scroll bare onlyToday={false} userId="u" />)
    expect(cardsShown()).toEqual([...ROWS].reverse().map(r => r.id))
  })
})

describe('packing a shuffled wall', () => {
  // a wall like the seeded one: words, quotes, a long entry, photos, a link, a
  // sound and notes, behind the add and edit squares
  const LONG = 'i keep saying i need more time. what i think i need is one quiet hour with nothing in it. not a plan, not a list. yesterday i got twenty minutes by accident, on the walk home.'
  const items = [
    J('w1', { entry: 'take up space.', tile_bg: 'pink' }), J('w2', { entry: 'one quiet hour is enough to start.', tile_bg: 'gold' }),
    J('w3', { kind: 'quote', entry: 'you don’t have to be certain to begin.', tile_bg: 'sage' }), J('w4', { entry: LONG, tile_bg: 'blue' }),
    J('w5', { entry: 'rest is part of the work.' }), J('p1', { kind: 'photo', image_url: 'u' }), J('p2', { kind: 'photo', image_url: 'u' }),
    J('l1', { kind: 'link', link_url: 'https://example.test', link_title: 'the case for slow mornings' }),
    J('s1', { kind: 'sound', audio_ms: 9000, entry: 'rain on the roof' }),
    { type: 'note', id: 'note-n1', card: { id: 'n1', text: 'Take up space.' } }, { type: 'note', id: 'note-n2', card: { id: 'n2', text: 'Slower is not the same as behind.', tile_bg: 'pink' } },
  ]
  const TOOLS = [{ type: 'add', id: 'add' }, { type: 'edit', id: 'edit' }]
  it('two hundred seeds: no overlaps; add leads the first row and edit closes it; holes taller than a row and a half stay rare', () => {
    let holed = 0
    for (let s = 1; s <= 200; s++) {
      const wall = packWall([...TOOLS, ...shuffleWall(items, s)], { cols: 4, width: 416, ratios: { p1: 0.75, p2: 1.5 } })
      expect(wallOverlaps(wall)).toBe(0)
      expect(wall.tiles[0]).toMatchObject({ kind: 'add', col: 0, top: 0 })
      expect(wall.tiles.find(t => t.kind === 'edit')).toMatchObject({ col: 3, top: 0, w: 1 })
      if (wallHoles(wall, 4, 1.5 * (wall.colW + wall.gap))) holed++
    }
    expect(holed / 200).toBeLessThan(0.05)
  })
})
