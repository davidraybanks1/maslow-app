import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor, cleanup } from '@testing-library/react'

// a fake supabase: sign-out, the auth listener, a journal delete that hands
// back the deleted rows, and storage removal to watch
let authListener = null
const signOut = vi.fn(async () => ({ error: null }))
const removed = [] // [bucket, paths]
let deletedRows = []
vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: cb => { authListener = cb; return { data: { subscription: { unsubscribe: () => {} } } } },
      signOut: (...a) => signOut(...a),
    },
    from: () => ({
      delete: () => ({ eq: () => ({ select: async () => ({ data: deletedRows, error: null }) }) }),
    }),
    storage: {
      from: bucket => ({ remove: paths => { removed.push([bucket, paths]); return Promise.resolve({ error: null }) } }),
    },
  },
}))
vi.mock('@sentry/capacitor', () => ({ captureException: () => {}, addBreadcrumb: () => {}, withScope: () => {}, setUser: () => {} }))

// a phone with one reminder waiting, to see that sign-out still cancels it
const cancel = vi.fn(async () => {})
vi.mock('@capacitor/core', async orig => {
  const real = await orig()
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => true, getPlatform: () => 'ios' } }
})
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: async () => ({ notifications: [{ id: 1 }] }),
    cancel: (...a) => cancel(...a),
  },
}))

const { useAppState, clearLocalSession, signOutEverywhere, deleteJournalEntry, SIGN_OUT_KEEP_KEYS } = await import('../../src/lib/store')
const { readLineDraft, writeLineDraft } = await import('../../src/lib/dayLines')

const AUTH_KEY = 'sb-abcdefgh-auth-token'

// one person's leftovers: a draft in each composer, the line draft, the
// practice they marked from an anchor, and the device flag that should stay
function leaveThingsBehind() {
  localStorage.setItem('bloom_words_draft', JSON.stringify({ text: 'words i was writing' }))
  localStorage.setItem('bloom_write_draft', JSON.stringify({ kind: 'link', linkUrl: 'example.test', text: 'a link i was saving' }))
  localStorage.setItem('bloom_rewrite_draft', JSON.stringify({ text: 'a rewrite half done' }))
  writeLineDraft('u1', { text: 'a line about my day', anchor: true })
  localStorage.setItem('bloom.anchorPractice.u1', JSON.stringify({ a1: '2026-12-22' }))
  localStorage.setItem('loam_composer_draft', 'an older draft')
  localStorage.setItem('some_key_added_later', 'personal')
  sessionStorage.setItem('maslow_onboarding_v1', JSON.stringify({ name: 'someone' }))
  localStorage.setItem('notifPrimedOnDevice', '1')
  localStorage.setItem(AUTH_KEY, 'session')
}
const PERSONAL = ['bloom_words_draft', 'bloom_write_draft', 'bloom_rewrite_draft', 'bloom.lineDraft.u1', 'bloom.anchorPractice.u1', 'loam_composer_draft', 'some_key_added_later']
function expectCleared() {
  for (const k of PERSONAL) expect(localStorage.getItem(k), k).toBeNull()
  expect(readLineDraft('u1')).toBeNull()
  expect(sessionStorage.getItem('maslow_onboarding_v1')).toBeNull()
  for (const k of SIGN_OUT_KEEP_KEYS) expect(localStorage.getItem(k), k).not.toBeNull()
}

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear()
  signOut.mockClear(); cancel.mockClear()
  removed.length = 0; deletedRows = []; authListener = null
})
afterEach(cleanup)

describe('sign-out clears the device (30a, X3)', () => {
  it('the keep-list is short and holds only device flags', () => {
    expect(SIGN_OUT_KEEP_KEYS).toEqual(['notifPrimedOnDevice'])
  })

  it('every draft and per-person key goes; the keep-list stays; reminders are cancelled', async () => {
    leaveThingsBehind()
    for (const k of PERSONAL) expect(localStorage.getItem(k), k).not.toBeNull()
    await clearLocalSession()
    expectCleared()
    expect(cancel).toHaveBeenCalledWith({ notifications: [{ id: 1 }] })
  })

  it('leaves the auth session keys to supabase, so a sign-out in flight is not cut across', async () => {
    leaveThingsBehind()
    await clearLocalSession()
    expect(localStorage.getItem(AUTH_KEY)).toBe('session')
  })

  it('signOutEverywhere: signs out, then clears', async () => {
    leaveThingsBehind()
    await signOutEverywhere()
    expect(signOut).toHaveBeenCalledTimes(1)
    expectCleared()
  })

  it('signOutEverywhere with no connection: drops the session locally, and still clears', async () => {
    leaveThingsBehind()
    signOut.mockResolvedValueOnce({ error: new Error('offline') })
    await signOutEverywhere()
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' })
    expectCleared()
  })

  it('the SIGNED_OUT event (a sign-out from anywhere) clears too', async () => {
    renderHook(() => useAppState())
    await waitFor(() => expect(authListener).toBeTypeOf('function'))
    leaveThingsBehind()
    await act(async () => { authListener('SIGNED_OUT', null) })
    expectCleared()
    await waitFor(() => expect(cancel).toHaveBeenCalled())
    // what is cached afterwards is a blank start, nobody's
    const cached = JSON.parse(localStorage.getItem('maslow_state') || '{}')
    expect(cached.userId ?? null).toBeNull()
  })

  it('storage that cannot be read does not stop the reminders being cancelled', async () => {
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('denied') })
    localStorage.setItem('bloom_words_draft', 'x')
    await expect(clearLocalSession()).resolves.toBeUndefined()
    spy.mockRestore()
    expect(cancel).toHaveBeenCalled()
  })
})

describe('deleting a row copied from the old notes keeps its photo (30a, H1)', () => {
  const PHOTO = 'https://x.supabase.co/storage/v1/object/sign/note-images/u1/123.jpg?token=t'

  it('an ordinary photo row: the file is removed', async () => {
    deletedRows = [{ source_note_id: null }]
    expect(await deleteJournalEntry('j1', PHOTO)).toEqual({ error: null })
    expect(removed).toEqual([['note-images', ['u1/123.jpg']]])
  })

  it('a row with source_note_id: no storage removal at all', async () => {
    deletedRows = [{ source_note_id: 'n1' }]
    expect(await deleteJournalEntry('j1', PHOTO)).toEqual({ error: null })
    expect(removed).toEqual([])
  })

  it('nothing came back as deleted: the photo is left alone', async () => {
    deletedRows = []
    await deleteJournalEntry('j1', PHOTO)
    expect(removed).toEqual([])
  })

  it('a sound’s clip is still removed', async () => {
    deletedRows = [{ source_note_id: null }]
    await deleteJournalEntry('j1', null, 'u1/clip.wav')
    expect(removed).toEqual([['journal-audio', ['u1/clip.wav']]])
  })
})
