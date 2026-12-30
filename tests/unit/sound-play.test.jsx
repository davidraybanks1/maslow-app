import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react'

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
const deleteJournalEntry = vi.fn(() => Promise.resolve({ error: null }))
const signedSoundUrl = vi.fn(path => Promise.resolve(`https://signed.test/${path}`))
let ready = {} // path -> a signed URL ready now
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: (...a) => deleteJournalEntry(...a),
  updateNoteDeckCard: vi.fn(),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: (...a) => signedSoundUrl(...a),
  cachedSoundUrl: path => ready[path] || null,
}))

const player = await import('../../src/lib/soundPlayer')
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
const { default: SoundOpen } = await import('../../src/screens/today/SoundOpen')

// a stand-in for the browser's <audio>: it remembers what it was told
const made = []
class FakeAudio {
  constructor() { this.src = ''; this.loop = false; this.paused = true; this.currentTime = 0; this.duration = NaN; this.on = {}; this.plays = 0; made.push(this) }
  addEventListener(t, fn) { (this.on[t] ||= []).push(fn) }
  fire(t) { for (const fn of this.on[t] || []) fn() }
  play() { this.plays++; this.paused = false; this.fire('play'); return Promise.resolve() }
  pause() { this.paused = true; this.fire('pause') }
  removeAttribute(n) { if (n === 'src') this.src = '' }
  load() {}
}
const el = () => made[made.length - 1]

const PK = Array.from({ length: 48 }, (_, i) => (i * 13) % 100)
const SOUND = { id: 's1', kind: 'sound', entry: '', audio_path: 'u/s1.wav', audio_ms: 23000, audio_peaks: PK, on_today: true, created_at: '2026-12-20T09:00:00Z', date_key: '2026-12-20' }
const SOUND2 = { ...SOUND, id: 's2', audio_path: 'u/s2.wav', entry: 'the rain on the roof', audio_ms: 9000 }
const WORDS = { id: 'w1', kind: 'entry', entry: 'take up space.', on_today: true, created_at: '2026-12-20T08:00:00Z' }

beforeEach(() => { made.length = 0; ready = {}; player.setAudioFactory(() => new FakeAudio()) })
afterEach(() => { cleanup(); updateScrollItem.mockClear(); deleteJournalEntry.mockClear(); signedSoundUrl.mockClear() })

const wall = rows => render(<KeptForToday rows={rows} deck={[]} onToggle={() => {}} scroll userId="u-1" canvas={{ rest: 'function' }} />)
const tap = (c, id) => fireEvent.click(c.querySelector(`[data-wall-id="${id}"] button`))
const tick = () => new Promise(r => setTimeout(r, 5))

describe('one sound at a time (14b)', () => {
  it('playing another stops the first', () => {
    player.play('a', 'https://x/a.wav', { duration: 5 })
    expect(player.getState()).toMatchObject({ id: 'a', playing: true })
    player.play('b', 'https://x/b.wav', { duration: 5 })
    expect(player.getState()).toMatchObject({ id: 'b', playing: true })
    expect(made).toHaveLength(1) // one element for the whole app
    expect(el().src).toBe('https://x/b.wav')
    // stopping a sound that is no longer the one playing changes nothing
    player.stop('a')
    expect(player.getState().id).toBe('b')
  })

  it('a newly opened sound starts with loop off', () => {
    player.play('a', 'https://x/a.wav')
    player.setLoop('a', true)
    expect(el().loop).toBe(true)
    player.play('b', 'https://x/b.wav')
    expect(player.getState().loop).toBe(false)
    expect(el().loop).toBe(false)
  })

  it('the app going to the background stops it', () => {
    player.play('a', 'https://x/a.wav')
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    expect(player.getState()).toMatchObject({ id: null, playing: false })
    expect(el().paused).toBe(true)
  })
})

describe('open and play (14b)', () => {
  it('a tap on a sound tile opens it and starts playing in that tap', async () => {
    ready['u/s1.wav'] = 'https://signed.test/ready'
    const { container } = wall([SOUND, WORDS])
    const before = made.length ? el().plays : 0
    tap(container, 's1')
    // played inside the click itself (no await in between)
    expect(el().plays).toBe(before + 1)
    expect(el().src).toBe('https://signed.test/ready')
    expect(player.getState()).toMatchObject({ id: 's1', playing: true })
    // (phase 37: the full-screen card, with the waveform and the player)
    const card = screen.getByRole('dialog')
    expect(card.parentElement).toBe(document.body)
    expect(card.firstElementChild.textContent).toMatch(/^sound · \d of \d←→close/)
    expect(screen.getByRole('slider', { name: 'the sound' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'pause' })).toBeTruthy()
  })

  it('a URL not signed yet: the player is woken in the tap, then given it', async () => {
    const { container } = wall([SOUND])
    tap(container, 's1')
    expect(el().plays).toBe(1) // woken in the tap
    await waitFor(() => expect(el().src).toBe('https://signed.test/u/s1.wav'))
    expect(player.getState()).toMatchObject({ id: 's1', playing: true })
  })

  it('never plays on load', async () => {
    wall([SOUND, SOUND2])
    await tick()
    expect(made.every(a => a.plays === 0)).toBe(true)
    expect(player.getState().id).toBe(null)
  })

  it('stops when the card closes, and when another card opens', async () => {
    ready['u/s1.wav'] = 'https://signed.test/1'
    const { container } = wall([SOUND, WORDS])
    tap(container, 's1')
    fireEvent.click(screen.getByRole('button', { name: 'close ✕' }))
    await act(tick)
    expect(player.getState().id).toBe(null)
    tap(container, 's1')
    expect(player.getState().id).toBe('s1')
    tap(document.body, 'w1')
    await act(tick)
    expect(player.getState().id).toBe(null)
  })

  it('stops when the person leaves Today', async () => {
    ready['u/s1.wav'] = 'https://signed.test/1'
    const { container, unmount } = wall([SOUND])
    tap(container, 's1')
    expect(player.getState().playing).toBe(true)
    unmount()
    await tick()
    expect(player.getState()).toMatchObject({ id: null, playing: false })
  })

  it('shows its own line above the waveform, as the anchor card always did', () => {
    ready['u/s2.wav'] = 'https://signed.test/2'
    const { container } = wall([SOUND2])
    tap(container, 's2')
    const card = screen.getByRole('dialog')
    const line = within(card).getByText('the rain on the roof')
    expect(line.tagName).toBe('P')
    expect(line.compareDocumentPosition(within(card).getByRole('slider')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('the opened sound’s controls (14b)', () => {
  beforeEach(() => { ready['u/s1.wav'] = 'https://signed.test/1' })

  it('scrub maths: where a tap lands on the waveform, as a time', () => {
    expect(player.timeAt(50, 200, 20)).toBe(5)
    expect(player.timeAt(-10, 200, 20)).toBe(0)
    expect(player.timeAt(300, 200, 20)).toBe(20)
    expect(player.timeAt(10, 0, 20)).toBe(0)
  })

  it('the waveform is a slider: arrows move 2 seconds, Space plays and pauses', () => {
    render(<SoundOpen row={SOUND} />)
    const slider = screen.getByRole('slider', { name: 'the sound' })
    expect(slider.getAttribute('aria-valuetext')).toBe('0 seconds of 23')
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(player.getState()).toMatchObject({ id: 's1', time: 2 })
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider.getAttribute('aria-valuetext')).toBe('4 seconds of 23')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(player.getState().time).toBe(2)
    expect(player.getState().playing).toBe(true)
    fireEvent.keyDown(slider, { key: ' ' })
    expect(player.getState().playing).toBe(false)
    fireEvent.keyDown(slider, { key: ' ' })
    expect(player.getState().playing).toBe(true)
    fireEvent.keyDown(slider, { key: 'End' })
    expect(player.getState().time).toBe(23)
    expect(slider.tabIndex).toBe(0)
  })

  it('pause and loop are real labelled buttons; loop repeats it', () => {
    render(<SoundOpen row={SOUND} />)
    fireEvent.click(screen.getByRole('button', { name: 'play' }))
    expect(screen.getByRole('button', { name: 'pause' })).toBeTruthy()
    const loop = screen.getByRole('button', { name: 'loop' })
    expect(loop.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(loop)
    expect(loop.getAttribute('aria-pressed')).toBe('true')
    expect(el().loop).toBe(true)
    expect(player.getState().loop).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'pause' }))
    expect(player.getState().playing).toBe(false)
    expect(screen.getByText('0:00 / 0:23')).toBeTruthy()
  })

  it('a tap on the waveform pauses and resumes; a drag moves through it', () => {
    render(<SoundOpen row={SOUND} />)
    const slider = screen.getByRole('slider', { name: 'the sound' })
    slider.getBoundingClientRect = () => ({ left: 0, top: 0, width: 230, height: 96, right: 230, bottom: 96 })
    fireEvent.pointerDown(slider, { clientX: 10, pointerType: 'touch' })
    fireEvent.pointerUp(slider, { clientX: 10 })
    expect(player.getState()).toMatchObject({ id: 's1', playing: true })
    fireEvent.pointerDown(slider, { clientX: 10, pointerType: 'touch' })
    fireEvent.pointerUp(slider, { clientX: 10 })
    expect(player.getState().playing).toBe(false)
    fireEvent.pointerDown(slider, { clientX: 20, pointerType: 'touch' })
    fireEvent.pointerMove(slider, { clientX: 100 })
    fireEvent.pointerUp(slider, { clientX: 115 })
    expect(player.getState().time).toBeCloseTo(11.5, 5)
  })
})

describe('edit and delete a sound (14b)', () => {
  beforeEach(() => { ready['u/s1.wav'] = 'https://signed.test/1' })

  it('edits its line, background, need and today; the sound itself stays', async () => {
    const { container } = wall([SOUND])
    tap(container, 's1')
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    expect(screen.getByText(/the sound itself stays as it is/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'mark words' })).toBeNull()
    fireEvent.change(screen.getByLabelText('a line in your words · optional'), { target: { value: 'the kettle' } })
    fireEvent.click(screen.getByRole('radio', { name: 'gold' }))
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalled())
    expect(updateScrollItem.mock.calls[0]).toEqual(['s1', expect.objectContaining({ text: 'the kettle', tileBg: 'gold' })])
    expect(updateScrollItem.mock.calls[0][1]).not.toHaveProperty('marks')
  })

  it('a sound needs no line, and ink is not written', async () => {
    const { container } = wall([{ ...SOUND, entry: 'x' }])
    tap(container, 's1')
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    fireEvent.change(screen.getByLabelText('a line in your words · optional'), { target: { value: '' } })
    const save = screen.getByRole('button', { name: 'save' })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(updateScrollItem).toHaveBeenCalled())
    expect(updateScrollItem.mock.calls[0][1]).not.toHaveProperty('tileBg')
  })

  it('delete asks twice, then removes the row and its stored file', async () => {
    const { container } = wall([SOUND])
    tap(container, 's1')
    fireEvent.click(screen.getByRole('button', { name: 'edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'delete' }))
    expect(deleteJournalEntry).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'delete for good?' }))
    await waitFor(() => expect(deleteJournalEntry).toHaveBeenCalledWith('s1', undefined, 'u/s1.wav'))
  })
})
