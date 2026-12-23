import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 28c: tags in the Bloom Scroll look. Every behaviour and word stays.

const db = vi.hoisted(() => ({ tags: [], counts: {}, create: null, del: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: () => Promise.resolve(db.tags),
  loadCustomTagUsageCounts: () => Promise.resolve(db.counts),
  createCustomTag: (...a) => db.create(...a),
  deleteCustomTag: (...a) => db.del(...a),
}))
const { default: ManageTags } = await import('../../src/components/ManageTags')

beforeEach(() => {
  db.tags = [{ id: 't1', label: 'kids' }, { id: 't2', label: 'work' }]
  db.counts = { kids: 14, work: 1 }
  db.create = vi.fn((uid, label) => Promise.resolve({ data: { id: 't9', label }, error: null }))
  db.del = vi.fn(() => Promise.resolve({ error: null }))
})
afterEach(cleanup)

async function show(props = {}) {
  const onClose = vi.fn()
  render(<ManageTags userId="u1" backTo="profile" onClose={onClose} {...props} />)
  await act(async () => {})
  return { onClose }
}

describe('the tags page', () => {
  it('the frame, the headline and its sub-line', async () => {
    await show()
    expect(screen.getByRole('button', { name: 'back to profile' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'tags' })).toBeTruthy()
    expect(document.querySelector('[data-tag-count]').textContent).toBe('2 of your own · on lines and blooms')
    expect(screen.getByRole('heading', { name: 'add a tag' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'your tags' })).toBeTruthy()
  })

  it('without a back: the close ✕', async () => {
    const { onClose } = await show({ backTo: undefined })
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'close tags' }))
    vi.advanceTimersByTime(250)
    vi.useRealTimers()
    expect(onClose).toHaveBeenCalled()
  })

  it('chips carry the count and their label', async () => {
    await show()
    const kids = screen.getByRole('button', { name: 'kids, 14 entries' })
    expect(kids.textContent).toBe('kids14')
    expect(screen.getByRole('button', { name: 'work, 1 entries' })).toBeTruthy()
  })

  it('add: the field, a solid add, and the error words', async () => {
    await show()
    const field = screen.getByLabelText('new tag')
    expect(field.getAttribute('placeholder')).toBe('e.g. kids, work, travel')
    const add = screen.getByRole('button', { name: 'add' })
    expect(add.disabled).toBe(true)
    fireEvent.change(field, { target: { value: 'Kids' } })
    await act(async () => { fireEvent.click(add) })
    expect(screen.getByRole('alert').textContent).toBe('you already have that one.')
    expect(db.create).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '  Travel  ' } })
    await act(async () => { fireEvent.click(add) })
    expect(db.create).toHaveBeenCalledWith('u1', 'travel')
    expect(screen.getByRole('button', { name: 'travel, 0 entries' })).toBeTruthy()
    expect(document.querySelector('[data-tag-count]').textContent).toBe('3 of your own · on lines and blooms')
  })

  it('a failed save says so', async () => {
    db.create = vi.fn(() => Promise.resolve({ data: null, error: { code: 'x' } }))
    await show()
    fireEvent.change(screen.getByLabelText('new tag'), { target: { value: 'trips' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'add' })) })
    expect(screen.getByRole('alert').textContent).toBe("couldn't save. try again.")
  })

  it('none yet', async () => {
    db.tags = []
    await show()
    expect(screen.getByText('none yet.')).toBeTruthy()
    expect(document.querySelector('[data-tag-count]').textContent).toBe('0 of your own · on lines and blooms')
  })
})

describe('the tag sheet', () => {
  it('label "tag", the headline, "on 14 entries", delete in two taps with the note', async () => {
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'kids, 14 entries' }))
    const d = screen.getByRole('dialog', { name: 'tag kids' })
    expect(d.textContent).toMatch(/^tag/)
    expect(within(d).getByRole('heading', { name: 'kids' })).toBeTruthy()
    expect(d.querySelector('[data-tag-uses]').textContent).toBe('on 14 entries')
    expect(d.textContent).not.toContain("entries keep it. it just won't be offered again.")
    fireEvent.click(within(d).getByRole('button', { name: 'delete' }))
    expect(db.del).not.toHaveBeenCalled()
    expect(d.textContent).toContain("entries keep it. it just won't be offered again.")
    await act(async () => { fireEvent.click(within(d).getByRole('button', { name: 'tap again to delete' })) })
    expect(db.del).toHaveBeenCalledWith('t1')
    expect(screen.queryByRole('button', { name: /^kids/ })).toBeNull()
  })

  it('one entry is singular; not now closes it', async () => {
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'work, 1 entries' }))
    expect(document.querySelector('[data-tag-uses]').textContent).toBe('on 1 entry')
    fireEvent.click(screen.getByRole('button', { name: 'not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a failed delete puts it back and says so', async () => {
    db.del = vi.fn(() => Promise.resolve({ error: { code: 'x' } }))
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'work, 1 entries' }))
    fireEvent.click(screen.getByRole('button', { name: 'delete' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'tap again to delete' })) })
    expect(screen.getByRole('button', { name: 'work, 1 entries' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe("couldn't delete. try again.")
  })
})

describe('the look', () => {
  it('no red, no pills, type never under 12px', () => {
    const css = readFileSync(join(__dirname, '../../src/components/ManageTags.module.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/--bloom-signal|--destructive|#FF3B14|\bred\b|999px|--loam-/i)
    for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12)
  })
})
