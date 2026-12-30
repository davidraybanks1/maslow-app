import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../../src/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => ({}) } }))

const { moveOldPageDraft, OLD_PAGE_DRAFT_KEY } = await import('../../src/lib/oldPageDraft')
const { readLineDraft, writeLineDraft } = await import('../../src/lib/dayLines')
const { readSetAside } = await import('../../src/lib/sync')

const U = 'u1'
const old = d => localStorage.setItem(OLD_PAGE_DRAFT_KEY, JSON.stringify(d))
const oldLeft = () => localStorage.getItem(OLD_PAGE_DRAFT_KEY)

beforeEach(() => { localStorage.clear() })

// Phase 49b: the old desktop page's draft must not be lost. (Made-up words.)
describe('the old page’s draft comes along', () => {
  it('nothing there: nothing happens', () => {
    expect(moveOldPageDraft(U)).toBeNull()
    expect(readLineDraft(U)).toBeNull()
    expect(readSetAside(U)).toEqual([])
  })

  it('the new draft is empty: the old words become it, with their need and tag', () => {
    old({ text: 'half a thought\n\nand a second paragraph', needId: 'rest', custom: 'walking', image: null })
    expect(moveOldPageDraft(U)).toEqual({ words: 'draft', picture: null })
    expect(readLineDraft(U)).toMatchObject({ text: 'half a thought\n\nand a second paragraph', needId: 'rest', custom: 'walking', onToday: false, anchor: false, continuesId: null })
    expect(readSetAside(U)).toEqual([])
    expect(oldLeft()).toBeNull()
  })

  it('the new draft has words: it is left alone, and the old words go to "not saved"', () => {
    writeLineDraft(U, { text: 'already here', onToday: true })
    old({ text: 'from the old page', needId: 'rest' })
    expect(moveOldPageDraft(U)).toEqual({ words: 'aside', picture: null })
    expect(readLineDraft(U)).toMatchObject({ text: 'already here', onToday: true, needId: null })
    expect(readSetAside(U).map(a => a.text)).toEqual(['from the old page'])
    expect(oldLeft()).toBeNull()
  })

  // (phase 49b2) an addition has its own place, so it is not the page's draft
  it('an addition an older build left in the page’s place is moved to its own, not overwritten; the old words become the draft', () => {
    localStorage.setItem(`bloom.lineDraft.${U}`, JSON.stringify({ text: 'an answer', continuesId: 'row-1', at: '2026-12-22T13:58:00Z' }))
    old({ text: 'from the old page' })
    expect(moveOldPageDraft(U).words).toBe('draft')
    expect(readLineDraft(U)).toMatchObject({ text: 'from the old page', continuesId: null })
    expect(readLineDraft(`${U}.adds.row-1`)).toMatchObject({ text: 'an answer', continuesId: 'row-1' })
    expect(readSetAside(U)).toEqual([])
  })
  it('an unfinished addition in its own place does not stop the old words becoming the draft', () => {
    writeLineDraft(`${U}.adds.row-1`, { text: 'an answer' })
    old({ text: 'from the old page' })
    expect(moveOldPageDraft(U).words).toBe('draft')
    expect(readLineDraft(`${U}.adds.row-1`).text).toBe('an answer')
  })

  it('a picture cannot come along: it is named in "not saved", by its file name only', () => {
    old({ text: 'words with a picture', image: 'https://pictures.example.test/notes/u1/kettle.jpg?token=abc' })
    expect(moveOldPageDraft(U)).toEqual({ words: 'draft', picture: 'kettle.jpg' })
    expect(readLineDraft(U).text).toBe('words with a picture')
    const aside = readSetAside(U).map(a => a.text)
    expect(aside).toEqual(['a picture was on your old page and could not come along: kettle.jpg'])
    expect(aside.join(' ')).not.toMatch(/https|token/)
  })

  it('a picture and a draft already there: both the words and the picture’s name are set aside', () => {
    writeLineDraft(U, { text: 'already here' })
    old({ text: 'old words', image: 'notes/u1/sky.png' })
    expect(moveOldPageDraft(U)).toEqual({ words: 'aside', picture: 'sky.png' })
    expect(readSetAside(U).map(a => a.text)).toEqual(['old words', 'a picture was on your old page and could not come along: sky.png'])
  })

  it('it happens once: a second look finds nothing and changes nothing', () => {
    old({ text: 'once' })
    moveOldPageDraft(U)
    expect(moveOldPageDraft(U)).toBeNull()
    expect(readLineDraft(U).text).toBe('once')
    expect(readSetAside(U)).toEqual([])
  })

  it('blank or broken old drafts are cleared, and nothing is made of them', () => {
    old({ text: '   \n ' })
    expect(moveOldPageDraft(U)).toBeNull()
    expect(oldLeft()).toBeNull()
    localStorage.setItem(OLD_PAGE_DRAFT_KEY, '{not json')
    expect(moveOldPageDraft(U)).toBeNull()
    expect(oldLeft()).toBeNull()
    expect(readLineDraft(U)).toBeNull()
  })

  it('nobody signed in: the old draft waits', () => {
    old({ text: 'waiting' })
    expect(moveOldPageDraft(null)).toBeNull()
    expect(oldLeft()).not.toBeNull()
  })

  it('the device will not keep the words anywhere: the old draft stays where it is', () => {
    writeLineDraft(U, { text: 'already here' })
    old({ text: 'must not be lost' })
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new Error('full') }
    try {
      expect(moveOldPageDraft(U).words).toBeNull()
    } finally { Storage.prototype.setItem = set }
    expect(JSON.parse(oldLeft()).text).toBe('must not be lost')
    expect(readLineDraft(U).text).toBe('already here')
  })

  it('all 20,000 characters come along', () => {
    const long = 'word '.repeat(4000)
    old({ text: long })
    moveOldPageDraft(U)
    expect(readLineDraft(U).text).toBe(long)
  })

  it('says it was set aside, so the quiet bar counts it', () => {
    writeLineDraft(U, { text: 'already here' })
    old({ text: 'old words' })
    const heard = vi.fn()
    window.addEventListener('maslow:set-aside', heard)
    moveOldPageDraft(U)
    window.removeEventListener('maslow:set-aside', heard)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard.mock.calls[0][0].detail).toEqual({ count: 1 })
  })
})
