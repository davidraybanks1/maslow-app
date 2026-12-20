import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ADD_TYPES, addPreset } from '../../src/lib/todayBloom'
import AddSheet from '../../src/screens/today/AddSheet'

afterEach(cleanup)

describe('ADD_TYPES and addPreset', () => {
  it('four ways in, in order: image, words, link, sound, each with its line', () => {
    expect(ADD_TYPES.map(t => t.type)).toEqual(['image', 'words', 'link', 'sound'])
    expect(ADD_TYPES.map(t => t.line)).toEqual(['photo · screenshot', 'a line · a page · a quote', 'a pointer + your line', 'up to 30 seconds'])
    expect(ADD_TYPES.every(t => t.glyph && t.label)).toBe(true)
  })
  it('no screenshot, write or quote way in', () => {
    expect(ADD_TYPES.some(t => ['screenshot', 'entry', 'quote', 'photo'].includes(t.type))).toBe(false)
  })
  it('opens its capture with for today on; an image says where it comes from', () => {
    expect(addPreset({ type: 'words' })).toEqual({ kind: 'words', onToday: true, needId: null })
    expect(addPreset({ type: 'link' })).toEqual({ kind: 'link', onToday: true, needId: null })
    expect(addPreset({ type: 'image', source: 'camera' })).toEqual({ kind: 'photo', onToday: true, needId: null, source: 'camera' })
    expect(addPreset({ type: 'image', source: 'library' })).toEqual({ kind: 'photo', onToday: true, needId: null, source: 'library' })
    expect(addPreset({ type: 'sound', source: 'record' })).toEqual({ kind: 'sound', onToday: true, needId: null, source: 'record' })
    expect(addPreset({ type: 'sound', source: 'file' })).toEqual({ kind: 'sound', onToday: true, needId: null, source: 'file' })
    expect(addPreset({ type: 'screenshot' })).toBeNull()
    expect(addPreset()).toBeNull()
  })
})

describe('AddSheet', () => {
  it('shows the tiles as a 2x2 grid of big tiles, with no tags and no add button', () => {
    render(<AddSheet onClose={() => {}} onAdd={() => {}} />)
    const group = screen.getByRole('group', { name: 'what to add' })
    expect([...group.querySelectorAll('button')].map(b => b.textContent)).toEqual([
      'imagephoto · screenshot', 'Aawordsa line · a page · a quote', '↗linka pointer + your line', '∿soundup to 30 seconds',
    ])
    // the mock's glyphs: a drawn frame, hill and sun for image; "Aa" in heavy type for words
    const [image, words] = group.querySelectorAll('button')
    const svg = image.querySelector('[aria-hidden="true"] svg')
    expect(svg.querySelector('rect')).toBeTruthy()
    expect(svg.querySelector('path')).toBeTruthy()
    expect(svg.querySelector('circle')).toBeTruthy()
    expect(words.querySelector('[aria-hidden="true"]').className).toMatch(/glyphWords/)
    expect(group.textContent).not.toMatch(/✎/)
    expect(screen.queryByText(/screenshot$/, { selector: 'button' })).toBeNull()
    expect(screen.queryByRole('button', { name: /for today/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'add to my scroll' })).toBeNull()
  })

  it('one tap goes straight into words or link', () => {
    const onAdd = vi.fn()
    render(<AddSheet onClose={() => {}} onAdd={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: /^words/ }))
    expect(onAdd).toHaveBeenLastCalledWith({ kind: 'words', onToday: true, needId: null })
    fireEvent.click(screen.getByRole('button', { name: /^link/ }))
    expect(onAdd).toHaveBeenLastCalledWith({ kind: 'link', onToday: true, needId: null })
  })

  it('image asks camera or photos first; Escape steps back, then closes', () => {
    const onAdd = vi.fn()
    const onClose = vi.fn()
    render(<AddSheet onClose={onClose} onAdd={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: /^image/ }))
    expect(onAdd).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /take a photo/ }))
    expect(onAdd).toHaveBeenLastCalledWith({ kind: 'photo', onToday: true, needId: null, source: 'camera' })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'what to add' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^image/ }))
    fireEvent.click(screen.getByRole('button', { name: /choose from photos/ }))
    expect(onAdd).toHaveBeenLastCalledWith({ kind: 'photo', onToday: true, needId: null, source: 'library' })
    fireEvent.click(screen.getByRole('button', { name: '← back' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sound asks record or a file first (14a); only a file without a microphone', () => {
    const onAdd = vi.fn()
    const md = navigator.mediaDevices
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new Error('no')) }, configurable: true })
    try {
      render(<AddSheet onClose={() => {}} onAdd={onAdd} />)
      fireEvent.click(screen.getByRole('button', { name: /^sound/ }))
      expect(onAdd).not.toHaveBeenCalled()
      expect(screen.getByRole('heading', { name: 'sound' })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /^record/ }))
      expect(onAdd).toHaveBeenLastCalledWith({ kind: 'sound', onToday: true, needId: null, source: 'record' })
      fireEvent.click(screen.getByRole('button', { name: /^choose a file/ }))
      expect(onAdd).toHaveBeenLastCalledWith({ kind: 'sound', onToday: true, needId: null, source: 'file' })
      cleanup()
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
      render(<AddSheet onClose={() => {}} onAdd={onAdd} />)
      fireEvent.click(screen.getByRole('button', { name: /^sound/ }))
      expect(screen.queryByRole('button', { name: /^record/ })).toBeNull()
      expect(screen.getByRole('button', { name: /^choose a file/ })).toBeTruthy()
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true })
    }
  })

  it('closes by the close control and by Escape', () => {
    const onClose = vi.fn()
    render(<AddSheet onClose={onClose} onAdd={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('the lifted add square', () => {
  it('shows a copy of the square above the dim on a phone only', () => {
    const box = { left: -13, top: 300, width: 98, height: 104 }
    render(<AddSheet onClose={() => {}} onAdd={() => {}} lift={box} />)
    expect(document.body.textContent).toContain('add to your scroll')
    expect([...document.querySelectorAll('[aria-hidden="true"]')].some(el => el.style.top === '300px')).toBe(true)
    cleanup()
    render(<AddSheet onClose={() => {}} onAdd={() => {}} lift={box} desk />)
    expect([...document.querySelectorAll('[aria-hidden="true"]')].some(el => el.style.top === '300px')).toBe(false)
  })
})
