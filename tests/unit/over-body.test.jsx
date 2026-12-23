import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'

vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  createCustomTag: vi.fn(),
  deleteCustomTag: vi.fn(),
  loadCustomTagUsageCounts: vi.fn(() => Promise.resolve({})),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
}))

const { default: OverBody } = await import('../../src/components/OverBody')
const { default: ManageTags } = await import('../../src/components/ManageTags')
const { default: OverlayEditor } = await import('../../src/components/bloom/OverlayEditor')

afterEach(cleanup)

// 32b: the full-screen surfaces that must cover the bottom bar are drawn into
// <body>, out of the page's scroll container (its own layer on an iPhone).
describe('surfaces drawn over the bottom bar', () => {
  const inContent = ui => render(<div data-scroll="" data-testid="content">{ui}</div>)

  it('OverBody puts its child in <body>, and events still reach the React parent', () => {
    const onClick = vi.fn()
    render(<div data-scroll="" data-testid="content" onClick={onClick}><OverBody><button type="button">inside</button></OverBody></div>)
    const btn = screen.getByRole('button', { name: 'inside' })
    expect(btn.parentElement).toBe(document.body)
    expect(screen.getByTestId('content').contains(btn)).toBe(false)
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('it leaves <body> when it closes', () => {
    const { rerender } = render(<OverBody><p>over</p></OverBody>)
    expect(screen.getByText('over')).toBeTruthy()
    rerender(<span />)
    expect(screen.queryByText('over')).toBeNull()
  })

  it('tags, full screen: in <body>; the desktop’s inline panel stays where it is put', async () => {
    inContent(<ManageTags userId="u" onClose={() => {}} />)
    const close = await screen.findByRole('button', { name: 'close tags' })
    expect(screen.getByTestId('content').contains(close)).toBe(false)
    cleanup()
    inContent(<ManageTags inline backTo="you" userId="u" onClose={() => {}} />)
    expect(screen.getByTestId('content').textContent).not.toBe('')
  })

  it('the photo text and highlight editor: in <body>', () => {
    inContent(<OverlayEditor src="x.jpg" overlay={null} kind="photo" onDone={() => {}} onCancel={() => {}} />)
    const dialog = screen.getByRole('dialog')
    expect(screen.getByTestId('content').contains(dialog)).toBe(false)
    expect(dialog.closest('[data-scroll]')).toBeNull()
  })
})
