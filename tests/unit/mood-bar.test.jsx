import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import BloomMood from '../../src/screens/today/BloomMood'

afterEach(cleanup)

const PHRASE = 'not answered yet for this part of the day'

function mood(props) {
  return render(
    <BloomMood pick={null} onPick={() => {}} feelings={{}} onSettle={() => {}} {...props} />
  )
}

describe('BloomMood: the thin red line for the current part of the day', () => {
  it('shows the line and the hidden phrase when the current part has no mood', () => {
    mood({ slot: 'morning', selections: {} })
    const line = screen.getByTestId('mood-bar')
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText(PHRASE)).toBeTruthy()
  })

  it('has no line once the current part has a mood', () => {
    mood({ slot: 'morning', selections: { morning: 'good' } })
    expect(screen.queryByTestId('mood-bar')).toBeNull()
    expect(screen.queryByText(PHRASE)).toBeNull()
  })

  it('never marks an earlier part of the day with no answer', () => {
    mood({ slot: 'evening', selections: { evening: 'mid' } })
    expect(screen.queryByTestId('mood-bar')).toBeNull()
    expect(screen.getByRole('button', { name: 'morning · —' })).toBeTruthy()
  })

  it('stays off while an earlier part is opened and the current part has an answer', () => {
    mood({ slot: 'midday', pick: 'morning', selections: { midday: 'bad' } })
    expect(screen.getByText('how did morning feel?')).toBeTruthy()
    expect(screen.queryByTestId('mood-bar')).toBeNull()
  })

  it('stays on while an answered earlier part is opened and the current part has none', () => {
    mood({ slot: 'midday', pick: 'morning', selections: { morning: 'good' } })
    expect(screen.getByTestId('mood-bar')).toBeTruthy()
  })

  it('goes on the same state change that lights the chip', () => {
    function Host() {
      const [sel, setSel] = useState({})
      return <BloomMood slot="morning" pick={null} onPick={() => {}} selections={sel} feelings={{}} onSettle={(s, b) => setSel(x => ({ ...x, [s]: b }))} />
    }
    render(<Host />)
    expect(screen.getByTestId('mood-bar')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'good' }))
    expect(screen.queryByTestId('mood-bar')).toBeNull()
  })
})
