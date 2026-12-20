import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import {
  RATE, MAX_SEC, formatTime, encodeWav, sliceToWav, sliceSpan, makeClip, peaks, peaksOf, resamplePeaks,
  barsFor, clampWindow, rangeLabel, refuseFile, recorderType, monoSamples, resample, MAX_FILE_BYTES,
} from '../../src/lib/audio'
import { soundPayload } from '../../src/lib/capture'
import { tileKind, tileText } from '../../src/lib/todayBloom'
import { shapesFor, packWall, shapeSize, wallOverlaps, wallKind } from '../../src/lib/scrollWall'
import { Tile } from '../../src/components/bloom/index.jsx'

afterEach(cleanup)

// something shaped like an AudioBuffer: channels of a sine, at rate, secs long
function fakeBuffer(secs, rate = 44100, channels = 2, amp = 0.5) {
  const length = Math.round(secs * rate)
  const data = Array.from({ length: channels }, () => {
    const d = new Float32Array(length)
    for (let i = 0; i < length; i++) d[i] = amp * Math.sin(i / 20)
    return d
  })
  return { numberOfChannels: channels, sampleRate: rate, length, duration: secs, getChannelData: c => data[c] }
}
const text = (buf, at, n) => String.fromCharCode(...new Uint8Array(buf, at, n))

describe('the pipeline (14a)', () => {
  it('writes a mono 16-bit 22,050 Hz WAV header', () => {
    const wav = encodeWav(new Float32Array(100), RATE)
    const v = new DataView(wav)
    expect(text(wav, 0, 4)).toBe('RIFF')
    expect(text(wav, 8, 4)).toBe('WAVE')
    expect(text(wav, 12, 4)).toBe('fmt ')
    expect(v.getUint16(20, true)).toBe(1) // PCM
    expect(v.getUint16(22, true)).toBe(1) // mono
    expect(v.getUint32(24, true)).toBe(22050)
    expect(v.getUint32(28, true)).toBe(44100) // bytes a second
    expect(v.getUint16(32, true)).toBe(2)
    expect(v.getUint16(34, true)).toBe(16)
    expect(text(wav, 36, 4)).toBe('data')
    expect(v.getUint32(40, true)).toBe(200)
    expect(v.getUint32(4, true)).toBe(36 + 200)
    expect(wav.byteLength).toBe(244)
  })

  it('clips the samples to -1..1 as 16-bit', () => {
    const v = new DataView(encodeWav(Float32Array.from([2, -2, 0, 0.5])))
    expect(v.getInt16(44, true)).toBe(32767)
    expect(v.getInt16(46, true)).toBe(-32768)
    expect(v.getInt16(48, true)).toBe(0)
    expect(v.getInt16(50, true)).toBe(16383)
  })

  it('never keeps more than 30.0 seconds (about 1.3 MB)', () => {
    const blob = sliceToWav(fakeBuffer(45), 0, 40)
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(44 + MAX_SEC * RATE * 2)
    expect(blob.size).toBeLessThan(1.33e6)
    const short = makeClip(fakeBuffer(12.5), 0, 30)
    expect(short.ms).toBe(12500)
    expect(short.blob.size).toBe(44 + 12.5 * RATE * 2)
  })

  it('slices from a start, inside the sound', () => {
    expect(sliceSpan(100, 48, 30)).toEqual({ start: 48, duration: 30 })
    expect(sliceSpan(100, 90, 30)).toEqual({ start: 90, duration: 10 })
    expect(sliceSpan(100, -5, 30)).toEqual({ start: 0, duration: 30 })
    expect(sliceSpan(20, 0, 30)).toEqual({ start: 0, duration: 20 })
    expect(sliceSpan(100, 10, 60)).toEqual({ start: 10, duration: 30 })
    // the samples taken are the ones from the start
    const b = fakeBuffer(4, 100, 1)
    b.getChannelData(0).set([1, 2, 3], 200)
    expect([...monoSamples(b, 200, 3)]).toEqual([1, 2, 3])
  })

  it('mixes the channels to one and resamples', () => {
    const b = { numberOfChannels: 2, sampleRate: 4, length: 2, getChannelData: c => (c ? Float32Array.from([1, 1]) : Float32Array.from([0, 0])) }
    expect([...monoSamples(b)]).toEqual([0.5, 0.5])
    expect(resample(Float32Array.from([0, 1, 0, 1]), 4, 2).length).toBe(2)
    expect(resample(new Float32Array(44100), 44100, RATE).length).toBe(RATE)
  })

  it('peaks: 48 whole numbers, 0 to 100, the loudest at 100; silence is all 0', () => {
    const p = peaks(fakeBuffer(3))
    expect(p).toHaveLength(48)
    expect(p.every(x => Number.isInteger(x) && x >= 0 && x <= 100)).toBe(true)
    expect(Math.max(...p)).toBe(100)
    expect(peaksOf(new Float32Array(1000))).toEqual(new Array(48).fill(0))
    expect(peaksOf(new Float32Array(0), 10)).toEqual(new Array(10).fill(0))
    const clip = makeClip(fakeBuffer(5), 0, 30)
    expect(clip.peaks).toHaveLength(48)
  })

  it('draws stored peaks at any count of bars, and counts the bars a width holds', () => {
    expect(resamplePeaks([10, 90, 20, 30], 2)).toEqual([90, 30])
    expect(resamplePeaks([50], 3)).toEqual([50, 50, 50])
    expect(resamplePeaks(null, 3)).toEqual([0, 0, 0])
    expect(resamplePeaks([150, -5], 2)).toEqual([100, 0])
    expect(barsFor(204, 3, 3)).toBe(34)
    expect(barsFor(0)).toBe(1)
  })

  it('formats time as 0:19', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(19.9)).toBe('0:19')
    expect(formatTime(78)).toBe('1:18')
    expect(formatTime(-3)).toBe('0:00')
  })

  it('records as mp4 where it can, else webm', () => {
    expect(recorderType(t => t === 'audio/mp4')).toBe('audio/mp4')
    expect(recorderType(t => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
    expect(recorderType(() => false)).toBe('')
  })
})

describe('choosing a file (14c maths)', () => {
  it('keeps the 30-second window inside the file', () => {
    expect(clampWindow(48, 120)).toBe(48)
    expect(clampWindow(-4, 120)).toBe(0)
    expect(clampWindow(100, 120)).toBe(90)
    expect(clampWindow(5, 20)).toBe(0) // shorter than 30: the whole
    expect(rangeLabel(48, 120)).toBe('0:48–1:18')
    expect(rangeLabel(200, 120)).toBe('1:30–2:00')
  })

  it('refuses a file over 40 MB before decoding, and what is not a sound', () => {
    expect(refuseFile({ name: 'a.mp3', type: 'audio/mpeg', size: MAX_FILE_BYTES + 1 })).toBe('large')
    expect(refuseFile({ name: 'a.mp3', type: 'audio/mpeg', size: MAX_FILE_BYTES })).toBeNull()
    expect(refuseFile({ name: 'memo.m4a', type: '', size: 10 })).toBeNull()
    expect(refuseFile({ name: 'a.pdf', type: 'application/pdf', size: 10 })).toBe('type')
    expect(refuseFile({ name: 'notes', type: '', size: 10 })).toBe('type')
    expect(refuseFile(null)).toBe('type')
  })
})

describe('a sound row', () => {
  it('saves kind sound with its path, length, peaks and line; ink is not written', () => {
    expect(soundPayload({ audioPath: 'u/x.wav', ms: 23456.4, peaks: [0, 50.4, 120], line: '  the rain  ', tileBg: 'ink', onToday: true, lens: 'calm', needId: 'rest' }))
      .toEqual({ kind: 'sound', entry: 'the rain', audio_path: 'u/x.wav', audio_ms: 23456, audio_peaks: [0, 50, 100], on_today: true, lens: 'calm', need_id: 'rest' })
    expect(soundPayload({ audioPath: 'u/x.wav', ms: 1000, peaks: [], tileBg: 'gold' }).tile_bg).toBe('gold')
    expect(soundPayload({ audioPath: 'u/x.wav', ms: 1000, line: 'x'.repeat(200) }).entry).toHaveLength(120)
    expect(soundPayload({ audioPath: null, ms: 1000 })).toBeNull()
    expect(soundPayload({ audioPath: 'u/x.wav', ms: 0 })).toBeNull()
  })

  it('reads as a sound tile, its text its own line', () => {
    expect(tileKind({ kind: 'sound', entry: '' })).toBe('sound')
    expect(tileText({ kind: 'sound', entry: ' the rain ' })).toBe('the rain')
    expect(wallKind({ type: 'row', id: 's', row: { kind: 'sound' } })).toBe('sound')
  })
})

describe('a sound on the wall (14a)', () => {
  const row = (id, entry = '') => ({ type: 'row', id, row: { id, kind: 'sound', entry, audio_ms: 23000, audio_peaks: [10, 80, 40] } })
  it('takes A (2 columns, one row) without a line and AL (4 columns, 124px) with one', () => {
    expect(shapesFor(row('a'))).toEqual(['A'])
    expect(shapesFor(row('b', 'the rain on the roof'))).toEqual(['AL'])
    expect(shapeSize('A', { cols: 4, colW: 98 })).toEqual([2, 98])
    expect(shapeSize('AL', { cols: 4, colW: 98 })).toEqual([4, 124])
    // a desktop's wider columns: the same proportions
    expect(shapeSize('AL', { cols: 6, colW: 116 })).toEqual([4, Math.round(116 * 124 / 98)])
  })

  it('packs among other tiles without overlap, and never grows', () => {
    const items = [
      { type: 'add', id: 'add' }, row('s1'),
      { type: 'row', id: 'e1', row: { id: 'e1', entry: 'rest is part of the work.' } },
      row('s2', 'the rain on the roof'),
      { type: 'row', id: 'e2', row: { id: 'e2', entry: 'take up space.' } },
      { type: 'row', id: 'p1', row: { id: 'p1', kind: 'photo', image_url: 'x' } },
    ]
    const wall = packWall(items, { cols: 4, width: 416 })
    expect(wallOverlaps(wall)).toBe(0)
    const s1 = wall.tiles.find(t => t.item.id === 's1')
    const s2 = wall.tiles.find(t => t.item.id === 's2')
    expect([s1.w, s1.h]).toEqual([2, 98])
    expect([s2.w, s2.h]).toEqual([4, 124])
    expect(s1.cap).toBe(s1.h)
    expect(s2.cap).toBe(s2.h)
  })

  it('draws its length and waveform, and its line when it has one; no play button, no label', () => {
    const plain = render(<Tile kind="sound" peaks={[10, 80, 40]} ms={23000} bare />).container
    expect(plain.textContent).toBe('0:23')
    expect(plain.querySelectorAll('svg rect').length).toBeGreaterThan(3)
    expect(plain.querySelector('button')).toBeNull()
    expect(plain.textContent).not.toMatch(/play|sound/)
    expect(plain.firstElementChild.className).toMatch(/tileSound/)
    expect(plain.firstElementChild.className).toMatch(/fieldInk/) // ink unless chosen
    cleanup()
    const lined = render(<Tile kind="sound" text="the rain on the roof" peaks={[10, 80, 40]} ms={9000} bg="gold" bare />).container
    expect(lined.textContent).toBe('0:09the rain on the roof')
    expect(lined.firstElementChild.className).toMatch(/fieldGold/)
  })
})
