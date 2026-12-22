import { describe, it, expect } from 'vitest'
import { capturePayload, canSave, normalizeUrl, restoreDraft, emptyDraft, draftIsEmpty } from '../../src/lib/capture'

const IMG = 'https://x.supabase.co/storage/v1/object/public/note-images/u/1.jpg'

describe('save payloads, one per kind', () => {
  it('words: the words, their kind, the mood of the moment', () => {
    expect(capturePayload({ kind: 'entry', text: '  had lunch outside.  ' }, { moodBand: 'good', moodFeeling: 'calm' }))
      .toEqual({ entry: 'had lunch outside.', kind: 'entry', mood_band: 'good', mood_feeling: 'calm' })
  })
  it('words with both tags: need and today', () => {
    expect(capturePayload({ kind: 'entry', text: 'words', needId: 'rest', onToday: true }))
      .toEqual({ entry: 'words', kind: 'entry', need_id: 'rest', on_today: true })
  })
  it('photo: kind and image, words optional', () => {
    expect(capturePayload({ kind: 'photo', imageUrl: IMG, text: '' }))
      .toEqual({ entry: '', kind: 'photo', image_url: IMG })
  })
  it('a screenshot (an older draft) saves as a photo: no new row is a screenshot', () => {
    expect(capturePayload({ kind: 'screenshot', imageUrl: IMG, text: 'from a friend' }))
      .toEqual({ entry: 'from a friend', kind: 'photo', image_url: IMG })
  })
  it('link: the address, their line, their own preview image; nothing from the page', () => {
    expect(capturePayload({ kind: 'link', linkUrl: 'quietwork.example/one-thing', linkTitle: ' the case for one thing ', imageUrl: IMG }))
      .toEqual({ entry: '', kind: 'link', link_url: 'https://quietwork.example/one-thing', link_title: 'the case for one thing', image_url: IMG })
  })
  it('quote: the words and the source line', () => {
    expect(capturePayload({ kind: 'quote', text: 'begin where you are.', source: 'a note from a friend' }))
      .toEqual({ entry: 'begin where you are.', kind: 'quote', link_title: 'a note from a friend' })
  })
})

describe('what can be saved', () => {
  it('needs words, an image, or a real address', () => {
    expect(canSave({ kind: 'entry', text: '   ' })).toBe(false)
    expect(canSave({ kind: 'photo' })).toBe(false)
    expect(canSave({ kind: 'link', linkUrl: 'not a link' })).toBe(false)
    expect(capturePayload({ kind: 'quote', text: '' })).toBeNull()
  })
  it('only http(s) links with a real host', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/')
    expect(normalizeUrl('http://a.example/x?y=1')).toBe('http://a.example/x?y=1')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('localhost')).toBeNull()
    expect(normalizeUrl('')).toBeNull()
  })
})

describe('drafts', () => {
  it('restores only what a draft holds', () => {
    expect(restoreDraft({ kind: 'link', linkUrl: 'a.example', extra: 1 })).toEqual({ ...emptyDraft(), kind: 'link', linkUrl: 'a.example' })
    expect(restoreDraft(null)).toEqual(emptyDraft())
  })
  it('an older saved draft with a key it no longer holds still loads, without it', () => {
    const back = restoreDraft({ kind: 'entry', text: 'kept', lens: 'calm', needId: 'rest' })
    expect(back).toEqual({ ...emptyDraft(), text: 'kept', needId: 'rest' })
    expect('lens' in back).toBe(false)
  })
  it('knows an empty draft', () => {
    expect(draftIsEmpty(emptyDraft())).toBe(true)
    expect(draftIsEmpty({ ...emptyDraft(), text: 'x' })).toBe(false)
  })
})
