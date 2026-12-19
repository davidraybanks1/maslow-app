import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ADD_TYPES, addPreset } from '../../src/lib/todayBloom'
import AddSheet from '../../src/screens/today/AddSheet'

afterEach(cleanup)

const NEEDS = [{ id: 'rest', name: 'rest' }, { id: 'movement', name: 'movement' }]

describe('addPreset', () => {
  it('offers the five ways in, in the board order', () => {
    expect(ADD_TYPES.map(t => t.label)).toEqual(['photo', 'write', 'link', 'screenshot', 'quote'])
    expect(ADD_TYPES.map(t => t.type)).toEqual(['photo', 'entry', 'link', 'screenshot', 'quote'])
  })
  it('defaults to for today, no need', () => {
    expect(addPreset({ type: 'photo' })).toEqual({ kind: 'photo', onToday: true, needId: null })
  })
  it('keeps the tags as chosen and refuses an unknown type', () => {
    expect(addPreset({ type: 'quote', onToday: false, needId: 'rest' })).toEqual({ kind: 'quote', onToday: false, needId: 'rest' })
    expect(addPreset({ type: 'video' })).toBeNull()
    expect(addPreset()).toBeNull()
  })
})

describe('AddSheet', () => {
  it('needs a type, never a tag; for today is on by default', () => {
    const onAdd = vi.fn()
    render(<AddSheet needs={NEEDS} onClose={() => {}} onAdd={onAdd} />)
    const go = screen.getByRole('button', { name: 'add to my scroll' })
    expect(go.disabled).toBe(true)
    expect(screen.getByRole('button', { name: /for today/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /link/ }))
    expect(go.disabled).toBe(false)
    fireEvent.click(go)
    expect(onAdd).toHaveBeenCalledWith({ kind: 'link', onToday: true, needId: null })
  })

  it('passes the chosen need and an untagged today', () => {
    const onAdd = vi.fn()
    render(<AddSheet needs={NEEDS} onClose={() => {}} onAdd={onAdd} />)
    fireEvent.click(screen.getByRole('button', { name: /write/ }))
    fireEvent.click(screen.getByRole('button', { name: /for today/ }))
    fireEvent.click(screen.getByRole('button', { name: 'rest' }))
    fireEvent.click(screen.getByRole('button', { name: 'add to my scroll' }))
    expect(onAdd).toHaveBeenCalledWith({ kind: 'entry', onToday: false, needId: 'rest' })
  })

  it('closes by the close control and by Escape', () => {
    const onClose = vi.fn()
    render(<AddSheet needs={NEEDS} onClose={onClose} onAdd={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('the lifted add square', () => {
  it('shows a copy of the square above the dim on a phone only', () => {
    const box = { left: -13, top: 300, width: 98, height: 104 }
    render(<AddSheet needs={NEEDS} onClose={() => {}} onAdd={() => {}} lift={box} />)
    expect(document.body.textContent).toContain('add to your scroll')
    expect([...document.querySelectorAll('[aria-hidden="true"]')].some(el => el.style.top === '300px')).toBe(true)
    cleanup()
    render(<AddSheet needs={NEEDS} onClose={() => {}} onAdd={() => {}} lift={box} desk />)
    expect([...document.querySelectorAll('[aria-hidden="true"]')].some(el => el.style.top === '300px')).toBe(false)
  })
})
