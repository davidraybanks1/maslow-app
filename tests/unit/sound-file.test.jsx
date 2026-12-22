import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const uploadSound = vi.fn(() => Promise.resolve({ path: 'u-1/abc.wav', error: null }))
const addCapture = vi.fn((u, d, s, row) => Promise.resolve({ data: { id: 'new', ...row }, error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  todayKey: () => '2026-12-20',
  addCapture: (...a) => addCapture(...a),
  uploadSound: (...a) => uploadSound(...a),
}))

// decoding is the browser's; here it hands back a buffer of the length asked
const decodeAudio = vi.fn()
vi.mock('../../src/lib/audio', async () => {
  const real = await vi.importActual('../../src/lib/audio')
  return { ...real, decodeAudio: (...a) => decodeAudio(...a), audioContext: () => null }
})

const { default: SoundSheet } = await import('../../src/screens/write/SoundSheet')
const { MAX_FILE_BYTES } = await import('../../src/lib/audio')

function buffer(secs, rate = 8000) {
  const length = Math.round(secs * rate)
  const d = new Float32Array(length)
  for (let i = 0; i < length; i++) d[i] = 0.4 * Math.sin(i / 9)
  return { numberOfChannels: 1, sampleRate: rate, length, duration: secs, getChannelData: () => d }
}
const STATE = { userId: 'u-1', canvas: { rest: 'function' }, customNeeds: [], moods: [], checkins: {} }
const mount = (onClose = () => {}) => render(<SoundSheet state={STATE} preset={{ kind: 'sound', onToday: true, needId: null, source: 'file' }} onClose={onClose} />)
const choose = (file) => fireEvent.change(screen.getByTestId('sound-file'), { target: { files: [file] } })
const fileOf = (name, type, size = 1000) => { const f = new File(['x'], name, { type }); Object.defineProperty(f, 'size', { value: size }); return f }

beforeEach(() => {
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:clip')
  globalThis.URL.revokeObjectURL = vi.fn()
  HTMLInputElement.prototype.click = vi.fn()
})
afterEach(() => { cleanup(); decodeAudio.mockReset(); uploadSound.mockClear(); addCapture.mockClear() })

describe('choose a file (14c)', () => {
  it('opens the file picker at once, for mp3, m4a and wav', () => {
    mount()
    expect(HTMLInputElement.prototype.click).toHaveBeenCalledTimes(1)
    const input = screen.getByTestId('sound-file')
    expect(input.getAttribute('accept')).toBe('audio/*,.mp3,.m4a,.wav')
  })

  it('refuses a file over 40 MB before decoding it', async () => {
    mount()
    choose(fileOf('long walk.m4a', 'audio/mp4', MAX_FILE_BYTES + 1))
    expect(await screen.findByText('that file can’t be opened here.')).toBeTruthy()
    expect(screen.getByText('long walk.m4a')).toBeTruthy()
    expect(decodeAudio).not.toHaveBeenCalled()
  })

  it('an unsupported or unreadable file: the plain box, "choose another" and "record instead"', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new Error('no')) }, configurable: true })
    mount()
    choose(fileOf('notes.pdf', 'application/pdf'))
    expect(await screen.findByText('that file can’t be opened here.')).toBeTruthy()
    expect(screen.getByText('mp3, m4a and wav work. a voice memo can be shared to Files first, then chosen here.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'choose another' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'record instead' })).toBeTruthy()
    cleanup()
    decodeAudio.mockRejectedValueOnce(new Error('cannot decode'))
    mount()
    choose(fileOf('memo.m4a', 'audio/x-m4a'))
    expect(await screen.findByText('that file can’t be opened here.')).toBeTruthy()
    expect(screen.getByText('memo.m4a')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'choose another' }))
    expect(HTMLInputElement.prototype.click).toHaveBeenCalled()
  })

  it('30 seconds or less goes straight to keep it', async () => {
    decodeAudio.mockResolvedValueOnce(buffer(12))
    mount()
    choose(fileOf('bird.mp3', 'audio/mpeg'))
    expect(await screen.findByRole('button', { name: 'keep it' })).toBeTruthy()
    expect(screen.getByText('0:12')).toBeTruthy()
    expect(screen.queryByText(/drag the box/)).toBeNull()
  })

  it('longer: the trim screen, a 30-second window that clamps to the ends, then keep it', async () => {
    decodeAudio.mockResolvedValueOnce(buffer(120))
    mount()
    choose(fileOf('the sea.wav', 'audio/wav'))
    expect(await screen.findByText('the sea.wav · 2:00')).toBeTruthy()
    expect(screen.getByText('0:00–0:30')).toBeTruthy()
    expect(screen.getByText('30 seconds · drag the box to choose')).toBeTruthy()
    expect(screen.getByText('only these 30 seconds are kept. the original file stays where it is.')).toBeTruthy()
    const win = screen.getByRole('slider', { name: 'the 30 seconds kept' })
    // its width is 30 s over the file's length
    expect(win.style.width).toBe('25%')
    for (let i = 0; i < 48; i++) fireEvent.keyDown(win, { key: 'ArrowRight' })
    expect(screen.getByText('0:48–1:18')).toBeTruthy()
    fireEvent.keyDown(win, { key: 'End' })
    expect(screen.getByText('1:30–2:00')).toBeTruthy() // clamped to the end
    fireEvent.keyDown(win, { key: 'ArrowRight' })
    expect(screen.getByText('1:30–2:00')).toBeTruthy()
    expect(win.style.left).toBe('75%')
    // a drag moves it, clamped at the start
    const box = win.parentElement
    Object.defineProperty(box, 'clientWidth', { value: 400, configurable: true })
    box.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 92 })
    fireEvent.pointerDown(box, { clientX: 350, pointerType: 'touch' })
    fireEvent.pointerMove(box, { clientX: -2000 })
    fireEvent.pointerUp(box)
    expect(screen.getByText('0:00–0:30')).toBeTruthy()
    fireEvent.pointerDown(box, { clientX: 50, pointerType: 'touch' })
    fireEvent.pointerMove(box, { clientX: 210 }) // 160px of 400 is 48 s
    fireEvent.pointerUp(box)
    expect(screen.getByText('0:48–1:18')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'use this part' }))
    expect(await screen.findByRole('button', { name: 'keep it' })).toBeTruthy()
    expect(screen.getByText('0:30')).toBeTruthy()
  })

  it('keeps the chosen 30 seconds: uploads the WAV, then saves the row', async () => {
    decodeAudio.mockResolvedValueOnce(buffer(20))
    const onClose = vi.fn()
    mount(onClose)
    choose(fileOf('kettle.m4a', 'audio/mp4'))
    await screen.findByRole('button', { name: 'keep it' })
    fireEvent.change(screen.getByLabelText('a line in your words · optional'), { target: { value: 'just before it boils' } })
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const blob = uploadSound.mock.calls[0][1]
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(44 + 20 * 22050 * 2)
    expect(addCapture.mock.calls[0][3]).toMatchObject({ kind: 'sound', entry: 'just before it boils', audio_path: 'u-1/abc.wav', audio_ms: 20000, on_today: true })
    expect(addCapture.mock.calls[0][3].audio_peaks).toHaveLength(48)
    expect(addCapture.mock.calls[0][3]).not.toHaveProperty('tile_bg') // ink, the default
  })

  it('a failed upload keeps the sound on screen and offers "try again"; nothing is sent twice', async () => {
    decodeAudio.mockResolvedValueOnce(buffer(5))
    uploadSound.mockResolvedValueOnce({ path: null, error: new Error('offline') })
    addCapture.mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
    const onClose = vi.fn()
    mount(onClose)
    choose(fileOf('a.wav', 'audio/wav'))
    fireEvent.click(await screen.findByRole('button', { name: 'keep it' }))
    expect(await screen.findByText('couldn’t keep that. your sound is still here.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'try again' }))
    // uploaded now, but the row fails: still here
    await waitFor(() => expect(addCapture).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('button', { name: 'try again' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'try again' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(uploadSound).toHaveBeenCalledTimes(2) // the failed one, then once
    expect(addCapture).toHaveBeenCalledTimes(2)
  })

  it('cancel on keep it asks once before the sound goes', async () => {
    decodeAudio.mockResolvedValueOnce(buffer(5))
    const onClose = vi.fn()
    mount(onClose)
    choose(fileOf('a.wav', 'audio/wav'))
    await screen.findByRole('button', { name: 'keep it' })
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'discard it?' }))
    expect(onClose).toHaveBeenCalled()
  })
})
