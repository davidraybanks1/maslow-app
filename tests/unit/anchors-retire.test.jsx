import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { createRef } from 'react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Phase 26d: notes to self are retired. The deck page, its store helpers and
// every way into it are gone; the profile's tile is anchors; onboarding seeds
// the chosen notes as quote blooms tagged an anchor; account deletion still
// clears the old note_deck rows.

// A fake supabase that records every table asked for and every row written.
const calls = []
const db = { journal: [], practices: [{ id: 'p' }] }
vi.mock('../../src/lib/supabase', () => {
  const chain = (rec, result) => {
    const c = {}
    for (const m of ['eq', 'is', 'lt', 'or', 'order', 'limit', 'not']) c[m] = (...a) => { rec.filters.push([m, ...a]); return c }
    c.select = cols => { rec.returning = cols; return c }
    c.single = async () => result()
    c.maybeSingle = async () => result()
    c.then = (ok, bad) => Promise.resolve(result()).then(ok, bad)
    return c
  }
  return {
    supabase: {
      from: table => ({
        select: cols => {
          const rec = { op: 'select', table, cols, filters: [] }; calls.push(rec)
          return chain(rec, () => ({ data: db[table] || [], error: null }))
        },
        insert: row => {
          const rec = { op: 'insert', table, row, filters: [] }; calls.push(rec)
          return chain(rec, () => ({ data: { id: `j${calls.length}`, ...row }, error: null }))
        },
        update: row => {
          const rec = { op: 'update', table, row, filters: [] }; calls.push(rec)
          return chain(rec, () => ({ data: [], error: null }))
        },
      }),
      auth: { getSession: async () => ({ data: { session: null } }), signOut: async () => ({}) },
      storage: { from: () => ({ remove: async () => ({}) }) },
      rpc: async () => ({ error: null }),
    },
  }
})
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {} }))

// reduced motion, so the sheet closes at once
window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })

const store = await import('../../src/lib/store')
const { default: ProfileMenu } = await import('../../src/components/ProfileMenu')
const { STARTER_NOTES, STARTER_PRACTICES } = await import('../../src/lib/starterContent')
const { isAnchorPractice } = await import('../../src/lib/anchors')
// (phase 45) a bloom with no file is kept in the outbox and sent later
const { sendWaiting } = await import('./helpers/sendWaiting')

const ROOT = join(__dirname, '../..')
const src = p => readFileSync(join(ROOT, p), 'utf8')
const walk = dir => readdirSync(join(ROOT, dir), { withFileTypes: true })
  .flatMap(d => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]))

beforeEach(() => { calls.length = 0; db.journal = []; db.practices = [{ id: 'p' }] })
afterEach(cleanup)

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname}{l.search}</p>
}

describe('the profile: an anchors tile', () => {
  function mount(count) {
    const ref = createRef()
    render(
      <MemoryRouter initialEntries={['/today']}>
        <Routes>
          <Route path="*" element={<><ProfileMenu ref={ref} hideTrigger needCount={9} anchorCount={count} /><Where /></>} />
        </Routes>
      </MemoryRouter>,
    )
    act(() => ref.current.open())
  }

  it('counts the anchors, on the tile and under the name; no notes to self anywhere', () => {
    mount(7)
    const tile = document.querySelector('[data-profile-anchors]')
    expect(tile.getAttribute('aria-label')).toBe('anchors, 7, open in threads')
    expect(document.body.textContent).toContain('9 needs · 7 anchors')
    expect(document.body.textContent).not.toMatch(/notes? to self/i)
    cleanup()
    mount(1)
    expect(document.body.textContent).toContain('9 needs · 1 anchor')
  })

  it('opens threads on the anchors chip', async () => {
    mount(3)
    fireEvent.click(document.querySelector('[data-profile-anchors]'))
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/threads?filter=anchors'))
  })
})

describe('no way into notes to self is left', () => {
  it('the deck page and its pieces are gone', () => {
    const files = walk('src')
    for (const f of ['ManageDeck.jsx', 'ManageDeck.module.css', 'NoteStack.jsx', 'NoteStack.module.css']) {
      expect(files.some(p => p.endsWith(f)), f).toBe(false)
    }
  })

  it('no route, panel, nav item or menu row opens it', () => {
    const app = src('src/App.jsx')
    expect(app).not.toMatch(/path="\/(notes|deck)/)
    expect(app).not.toMatch(/noteDeck|NoteDeck|onActiveDeckChanged/)
    const desk = src('src/components/DeskShell.jsx')
    expect(desk).not.toMatch(/'notes'|ManageDeck|noteDeck|onEditNotes/)
    for (const f of ['src/components/AppHeader.jsx', 'src/components/DesktopNav.jsx', 'src/components/ProfileMenu.jsx']) {
      expect(src(f), f).not.toMatch(/noteDeck|openDeck|'notes'/)
    }
    expect(src('src/screens/Today.jsx')).not.toMatch(/ManageDeck|NoteStack|noteDeck|openDeck/)
    expect(src('src/components/OnboardingTour.jsx')).not.toMatch(/target: 'note'|notes to self/)
  })

  it('the app no longer reads or writes note_deck, and the deck helpers are gone', () => {
    for (const f of walk('src').filter(p => /\.(js|jsx)$/.test(p))) {
      expect(src(f), f).not.toMatch(/from\(\s*['"]note_deck['"]\s*\)/)
    }
    for (const name of ['loadNoteDeck', 'loadNoteLibrary', 'addNoteToLibrary', 'archiveNoteDeckCard', 'restoreNoteDeckCard', 'addNoteDeckCard', 'updateNoteDeckCard', 'deleteNoteDeckCard', 'reorderNoteDeck', 'loadNoteHistory']) {
      expect(store[name], name).toBeUndefined()
    }
  })
})

describe('account deletion still clears note_deck', () => {
  it('the newest purge_user_data deletes a person’s note_deck rows, and delete-account calls it', () => {
    const defs = readdirSync(join(ROOT, 'supabase/migrations')).sort()
      .filter(f => /FUNCTION public\.purge_user_data/.test(src(`supabase/migrations/${f}`)))
    expect(defs.length).toBeGreaterThan(0)
    const latest = src(`supabase/migrations/${defs[defs.length - 1]}`)
    expect(latest).toMatch(/DELETE FROM note_deck\s+WHERE user_id = p_user_id;/)
    expect(latest).toMatch(/DELETE FROM journal\s+WHERE user_id = p_user_id;/)
    expect(src('supabase/functions/delete-account/index.ts')).toMatch(/rpc\('purge_user_data'/)
    expect(src('src/lib/store.js')).toMatch(/functions\/v1\/delete-account/)
  })

  it('the anchors migrations leave note_deck as it is', () => {
    for (const f of ['20261223000001_journal_anchors.sql', '20261223000002_notes_to_anchors.sql']) {
      const sql = src(`supabase/migrations/${f}`).replace(/--.*$/gm, '')
      expect(sql, f).not.toMatch(/(DROP|DELETE|UPDATE|ALTER TABLE)\s+(TABLE\s+)?(public\.)?note_deck/i)
    }
  })
})

describe('onboarding seeds anchors, not deck cards', () => {
  const inserts = () => calls.filter(c => c.op === 'insert')

  it('the chosen notes become quote blooms tagged an anchor, through the journal', async () => {
    const heard = vi.fn()
    window.addEventListener('maslow:entry-added', heard)
    const out = await store.seedStarterContent('u', { reflection: 'appreciation' }, {}, ['take up space.', '  ', 'slower is not behind.'])
    window.removeEventListener('maslow:entry-added', heard)
    // (phase 45) they are kept in the outbox and sent when they can be
    await sendWaiting('u')
    expect(calls.some(c => c.table === 'note_deck')).toBe(false)
    const rows = inserts().map(c => c.row)
    expect(rows.map(r => r.entry)).toEqual(['take up space.', 'slower is not behind.'])
    for (const r of rows) expect(r).toMatchObject({ kind: 'quote', anchor: true, user_id: 'u', date_key: store.todayKey() })
    expect(inserts().every(c => c.table === 'journal')).toBe(true)
    expect(out.anchors).toHaveLength(2)
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('none chosen: the starter three; never more than five', async () => {
    await store.seedStarterContent('u', {}, {}, [])
    await sendWaiting('u')
    expect(inserts().map(c => c.row.entry)).toEqual(STARTER_NOTES)
    calls.length = 0
    await store.seedStarterContent('u', {}, {}, ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    await sendWaiting('u')
    expect(inserts()).toHaveLength(5)
  })

  it('a journal that already has something: nothing seeded', async () => {
    db.journal = [{ id: 'old' }]
    await store.seedStarterContent('u', {}, {}, ['take up space.'])
    expect(inserts()).toHaveLength(0)
  })

  it('the starter reflection practice is the anchors one', () => {
    expect(STARTER_PRACTICES.reflection.filter(isAnchorPractice)).toEqual(['Read anchors'])
  })
})
