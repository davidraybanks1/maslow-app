import { describe, it, expect, vi, afterEach } from 'vitest'
import { useEffect, useState } from 'react'
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Phase 47c: a link on the wall, opened, and read. Every site, title and
// word here is made up.

const reported = []
vi.mock('@sentry/capacitor', () => {
  const note = (...a) => { reported.push(a) }
  return { captureException: note, captureMessage: note, addBreadcrumb: note, setContext: note, setExtra: note, setTag: note, withScope: () => {}, setUser: () => {} }
})
// Apple's reader, stood in for
const browser = { open: vi.fn(() => Promise.resolve()), web: vi.fn(() => Promise.resolve()), listeners: {} }
vi.mock('@capacitor/inappbrowser', () => ({
  InAppBrowser: {
    openInSystemBrowser: (...a) => browser.open(...a),
    openInWebView: (...a) => browser.web(...a),
    addListener: (name, f) => { browser.listeners[name] = f; return Promise.resolve({ remove() {} }) },
  },
  DefaultSystemBrowserOptions: { android: { showTitle: false }, iOS: { closeButtonText: 0, viewStyle: 2, animationEffect: 2, enableBarsCollapsing: true, enableReadersMode: false } },
  iOSViewStyle: { PAGE_SHEET: 0, FORM_SHEET: 1, FULL_SCREEN: 2 },
  DismissStyle: { CLOSE: 0, CANCEL: 1, DONE: 2 },
}))

const updateScrollItem = vi.fn(() => Promise.resolve({ error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  setJournalOnToday: vi.fn(() => Promise.resolve({ error: null })),
  setJournalAnchor: vi.fn(() => Promise.resolve({ error: null })),
  loadRewriteFor: vi.fn(() => Promise.resolve(null)),
  updateScrollItem: (...a) => updateScrollItem(...a),
  deleteJournalEntry: vi.fn(() => Promise.resolve({ error: null })),
  todayKey: () => '2026-12-28',
  updateJournalEntryTags: vi.fn(() => Promise.resolve({ error: null })),
  signedNoteImageUrl: vi.fn(() => Promise.resolve(null)),
  signedSoundUrl: vi.fn(() => Promise.resolve(null)),
  cachedSoundUrl: vi.fn(() => null),
}))
window.matchMedia = window.matchMedia || (q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))

const { linkFace, tileText, tileKind } = await import('../../src/lib/todayBloom')
const { shapesFor, packWall } = await import('../../src/lib/scrollWall')
const { firstLine, searchTexts } = await import('../../src/lib/lookBack')
const { createWallSeed, wallSeed, AWAY_MS } = await import('../../src/lib/wallSeed')
const { openPage, COULD_NOT_OPEN } = await import('../../src/lib/native')
const { Tile } = await import('../../src/components/bloom/index.jsx')
const { default: OpenCard } = await import('../../src/screens/today/OpenCard')
const { default: KeptForToday } = await import('../../src/screens/today/KeptForToday')
const { ADD_WORDS, ADD_WORDS_HINT } = await import('../../src/screens/today/LinkView')

const src = p => readFileSync(join(process.cwd(), 'src', p), 'utf8')
const said = [] // everything written to the console
const quiet = ['log', 'info', 'warn', 'error', 'debug'].map(k => vi.spyOn(console, k).mockImplementation((...a) => { said.push(a.map(String).join(' ')) }))
afterEach(() => { cleanup(); delete window.__nativeForTest; browser.open.mockClear(); browser.open.mockImplementation(() => Promise.resolve()); browser.web.mockClear(); updateScrollItem.mockClear(); updateScrollItem.mockImplementation(() => Promise.resolve({ error: null })); wallSeed.stay(false) })

const WORDS = 'the morning does not need you to win it. it only needs you to be there.'
const many = n => 'slow '.repeat(Math.ceil(n / 5)).slice(0, n).trim()
const base = { kind: 'link', on_today: true, need_id: null, created_at: '2026-12-27T20:40:00Z', date_key: '2026-12-27' }
const WITH = { ...base, id: 'w', link_url: 'https://www.slowpaper.example/essays/slow-mornings', link_title: 'the case for slow mornings', quoted_text: WORDS, entry: 'read this twice.' }
const TITLE = { ...base, id: 't', link_url: 'https://goodexits.example/leaving', link_title: 'how to leave a party early and well', quoted_text: null, entry: '' }
const BARE = { ...base, id: 'n', link_url: 'https://plainsite.example/x', link_title: null, quoted_text: null, entry: '' }
const OLD = { ...base, id: 'o', link_url: 'https://oldkeep.example/a', link_title: 'my own line', entry: 'my own line' }

describe('what a link shows', () => {
  it('the words lead; with none the title; with neither the site (never stored, without "www.")', () => {
    expect(linkFace(WITH)).toEqual({ words: WORDS, title: 'the case for slow mornings', site: 'slowpaper.example', own: 'read this twice.', lead: WORDS })
    expect(linkFace(TITLE).lead).toBe('how to leave a party early and well')
    expect(linkFace(BARE)).toMatchObject({ words: '', title: '', site: 'plainsite.example', lead: 'plainsite.example' })
    expect(tileText(WITH)).toBe(WORDS)
    expect(tileKind(WITH)).toBe('link') // words kept from it do not make it a quote
  })
  it('an older link, whose line only repeated its title, says it once', () => {
    expect(linkFace(OLD)).toMatchObject({ title: 'my own line', own: '', site: 'oldkeep.example' })
  })
  it('a thread’s line and search read the new text', () => {
    expect(firstLine(WITH)).toBe(WORDS)
    expect(firstLine(TITLE)).toBe('how to leave a party early and well')
    expect(firstLine({ kind: 'link', link_url: 'https://plainsite.example' })).toBe('a link')
    const texts = searchTexts(WITH).join(' ')
    expect(texts).toContain('only needs you to be there')
    expect(texts).toContain('slow mornings')
  })
})

describe('a link’s shape on the wall', () => {
  const sizes = { 393: { cols: 4, colW: (393 - 3 * 8) / 4 }, 320: { cols: 4, colW: (320 - 3 * 8) / 4 }, desk: { cols: 8, colW: 110 } }
  const item = row => ({ type: 'journal', id: row.id, row })
  for (const [name, at] of Object.entries(sizes)) {
    it(`${name}: no words, two columns; words of 20, 200 and 2000 characters, a quote’s band`, () => {
      expect(shapesFor(item(TITLE), at)).toEqual(['W'])
      expect(shapesFor(item(BARE), at)).toEqual(['W'])
      for (const n of [20, 200, 2000]) {
        const [shape] = shapesFor(item({ ...WITH, id: `w${n}`, quoted_text: many(n) }), at)
        expect(['F', 'F2']).toContain(shape)
        if (n >= 200 && at.cols === 4) expect(shape).toBe('F2')
      }
      // short words take one row where a row has room for them, the title
      // and the site; on the narrowest phone a row is too short, so two
      expect(shapesFor(item({ ...WITH, quoted_text: 'begin.' }), at)).toEqual([at.colW >= 90 ? 'F' : 'F2'])
    })
    it(`${name}: the wall holds them, with a 300-character title and a very long site, inside its width`, () => {
      const rows = [
        { ...WITH, id: 'a', quoted_text: many(20) }, { ...WITH, id: 'b', quoted_text: many(200) }, { ...WITH, id: 'c', quoted_text: many(2000), link_title: many(300) },
        { ...TITLE, id: 'd', link_title: many(300) }, { ...BARE, id: 'e', link_url: `https://${'verylongsitename'.repeat(8)}.example/x` },
      ]
      const width = at.cols * at.colW + (at.cols - 1) * 8
      const wall = packWall(rows.map(item), { cols: at.cols, width, ratios: {} })
      expect(wall.tiles).toHaveLength(5)
      for (const t of wall.tiles) {
        expect(t.left).toBeGreaterThanOrEqual(-0.5)
        expect(t.left + t.width).toBeLessThanOrEqual(width + 0.5)
        expect(t.h).toBeGreaterThan(40)
      }
      const band = wall.tiles.find(t => t.item.id === 'c')
      expect(Math.round(band.width)).toBe(Math.round(width))
    })
  }
})

describe('a link’s tile', () => {
  const face = row => render(<Tile kind="link" bare text={tileText(row)} link={linkFace(row)} onOpen={() => {}} />).container.querySelector('[data-link-face]')
  it('with words: the words in quote marks, then its title, its site, and the arrow last', () => {
    const el = face(WITH)
    expect(el.dataset.linkFace).toBe('words')
    expect([...el.children].map(c => c.textContent)).toEqual([`“${WORDS}”`, 'the case for slow mornings', 'slowpaper.example↗'])
    expect(el.querySelector('[data-link-foot]').lastElementChild.getAttribute('aria-hidden')).toBe('true')
    // one button, named by what it shows
    expect(screen.getByRole('button').textContent).toContain('the case for slow mornings')
  })
  it('without words the title leads; with neither, the site; the arrow always there', () => {
    const t = face(TITLE)
    expect(t.dataset.linkFace).toBe('title')
    expect([...t.children].map(c => c.textContent)).toEqual(['how to leave a party early and well', 'goodexits.example↗'])
    cleanup()
    const n = face(BARE)
    expect(n.dataset.linkFace).toBe('site')
    expect(n.textContent).toBe('plainsite.example↗')
  })
  it('what is on the page is text, never markup', () => {
    const el = face({ ...WITH, quoted_text: '<img src=x onerror="window.__hit = 1">', link_title: '<b>bold</b>' })
    expect(el.querySelector('img, b')).toBeNull()
    expect(el.textContent).toContain('<img src=x onerror=')
    expect(window.__hit).toBeUndefined()
  })
  it('the wall and the small tiles all hand the tile the same face', () => {
    expect(src('screens/today/KeptForToday.jsx')).toMatch(/link=\{tileKind\(it\.row\) === 'link' \? linkFace\(it\.row\) : undefined\}/)
    expect(src('screens/threads/ThreeBlooms.jsx')).toMatch(/link=\{kind === 'link' \? linkFace\(row\) : undefined\}/)
    // whole lines only: the tile counts them (no fixed clamp cutting through one)
    expect(src('components/bloom/index.jsx')).toMatch(/useLinkFit\(linkRef, !!face/)
  })
  it('an anchor that is a link is named by the words it shows', () => {
    render(<KeptForToday rows={[]} anchors={[WITH]} onToggle={() => {}} scroll userId="u" />)
    expect(screen.getByRole('button', { name: new RegExp(`not read yet, ${WORDS.slice(0, 20)}`) })).toBeTruthy()
  })
})

// a card over a row that takes saved changes, as a wall does
function Card({ row: first, onClose = () => {}, ...rest }) {
  const [row, setRow] = useState(first)
  useEffect(() => {
    const on = e => { if (e.detail?.entry?.id === first.id) setRow(e.detail.entry) }
    window.addEventListener('maslow:entry-updated', on)
    return () => window.removeEventListener('maslow:entry-updated', on)
  }, [first.id])
  return <OpenCard row={row} onClose={onClose} userId="u" canvas={{}} {...rest} />
}
const card = () => screen.queryByRole('dialog')

describe('a link, opened', () => {
  it('with words: "link" and "close ✕"; the words in quote marks, a rule, the title, the site, the person’s own words; no whole address', () => {
    render(<Card row={WITH} editable />)
    const c = card()
    expect(c.firstElementChild.textContent).toBe('linkclose ✕')
    const view = c.querySelector('[data-link-open]')
    expect(view.dataset.linkOpen).toBe('words')
    expect([...view.children].map(el => el.tagName === 'HR' ? '—' : el.textContent)).toEqual([`“${WORDS}”`, '—', 'the case for slow mornings', 'slowpaper.example', 'read this twice.'])
    expect(c.textContent).not.toContain('https://')
    expect(c.textContent).not.toContain('/essays/')
    expect(within(c).queryByRole('link')).toBeNull()
    expect(within(c).queryByRole('button', { name: /words from it/ })).toBeNull()
  })
  it('"read it" is its own row between the words and the foot, named with the site', () => {
    render(<Card row={{ ...WITH, quoted_text: many(2000) }} editable />)
    const c = card()
    const read = within(c).getByRole('button', { name: 'read it, slowpaper.example' })
    // not inside the part that scrolls, so it is in view however long the words are
    const body = c.children[1]
    expect(body.contains(read)).toBe(false)
    expect(read.parentElement.previousElementSibling).toBe(body)
    expect(read.parentElement.nextElementSibling).toBe(c.lastElementChild) // then the foot
    expect(read.textContent).toBe('read it↗')
  })
  it('no words: the title large, the site, and a quiet box; older links look as they did, and say their line once', () => {
    render(<Card row={TITLE} editable />)
    const view = card().querySelector('[data-link-open]')
    expect(view.dataset.linkOpen).toBe('no-words')
    expect(view.children[0].textContent).toBe('how to leave a party early and well')
    expect(view.children[1].textContent).toBe('goodexits.example')
    expect(view.children[2].textContent).toBe(`${ADD_WORDS}${ADD_WORDS_HINT}`)
    expect(ADD_WORDS).toBe('+ words from it')
    expect(ADD_WORDS_HINT).toBe('paste a line or two you want to keep.')
    cleanup()
    render(<Card row={OLD} editable />)
    expect(card().querySelector('[data-link-open]').textContent.split('my own line')).toHaveLength(2)
    cleanup()
    render(<Card row={BARE} editable />)
    expect(card().querySelector('[data-link-open]').children[0].textContent).toBe('plainsite.example')
  })
  it('the box is only where the card can be changed now: not read-only, not an anchor', () => {
    render(<Card row={TITLE} />)
    expect(within(card()).queryByRole('button', { name: /words from it/ })).toBeNull()
    expect(within(card()).getByRole('button', { name: 'read it, goodexits.example' })).toBeTruthy()
    cleanup()
    render(<Card row={TITLE} anchor editable />)
    expect(within(card()).queryByRole('button', { name: /words from it/ })).toBeNull()
    expect(within(card()).getByRole('button', { name: 'read it, goodexits.example' })).toBeTruthy()
  })
  it('the box opens an empty field in place; "keep" saves the words and the card shows them', async () => {
    render(<Card row={TITLE} editable />)
    fireEvent.click(within(card()).getByRole('button', { name: /words from it/ }))
    const field = within(card()).getByLabelText('words from it')
    expect(field.value).toBe('') // nothing is put there for the person
    expect(document.activeElement).toBe(field)
    expect(within(card()).getByRole('button', { name: 'keep' }).disabled).toBe(true)
    fireEvent.change(field, { target: { value: '“leave while it is still good.”' } })
    fireEvent.click(within(card()).getByRole('button', { name: 'keep' }))
    await waitFor(() => expect(card().querySelector('[data-link-open]').dataset.linkOpen).toBe('words'))
    // (the quote marks pasted round it are not kept twice)
    expect(updateScrollItem).toHaveBeenCalledWith('t', { quotedText: 'leave while it is still good.' })
    expect(card().querySelector('[data-link-open-words]').textContent).toBe('“leave while it is still good.”')
    expect(within(card()).queryByLabelText('words from it')).toBeNull()
  })
  it('nothing typed is lost to a stray tap, to Escape or to a save that fails; "cancel" puts the box back', async () => {
    const onClose = vi.fn()
    render(<Card row={TITLE} editable onClose={onClose} />)
    fireEvent.click(within(card()).getByRole('button', { name: /words from it/ }))
    const field = () => within(card()).getByLabelText('words from it')
    fireEvent.change(field(), { target: { value: 'go before the last song.' } })
    // a tap on the card, off any control
    fireEvent.click(card().children[1])
    fireEvent.click(card().lastElementChild)
    expect(onClose).not.toHaveBeenCalled()
    expect(field().value).toBe('go before the last song.')
    // a save that fails: the words stay in the field
    updateScrollItem.mockImplementation(() => Promise.resolve({ error: { message: 'no' } }))
    fireEvent.click(within(card()).getByRole('button', { name: 'keep' }))
    await waitFor(() => expect(within(card()).getByRole('alert')).toBeTruthy())
    expect(field().value).toBe('go before the last song.')
    // Escape in the field closes the field, never the card
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(within(card()).getByRole('button', { name: /words from it/ })).toBeTruthy()
    // and once it is shut, a tap closes the card as before
    fireEvent.click(card().children[1])
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('a tap on "read it" or on the box never closes the card', () => {
    const onClose = vi.fn()
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<Card row={TITLE} editable onClose={onClose} />)
    fireEvent.click(within(card()).getByRole('button', { name: 'read it, goodexits.example' }))
    fireEvent.click(within(card()).getByRole('button', { name: /words from it/ }))
    expect(onClose).not.toHaveBeenCalled()
    opened.mockRestore()
  })
  it('the same view in the card that opens in place (KeptOpen), and in the older sheet', async () => {
    // (phase 50: no wall opens one in place any more; the component is as it was)
    const { default: KeptOpen } = await import('../../src/screens/today/KeptOpen')
    const { MemoryRouter } = await import('react-router-dom')
    render(<MemoryRouter><KeptOpen row={WITH} id="kept-open-w" onToggle={() => {}} onFold={() => {}} userId="u" /></MemoryRouter>)
    const region = screen.getByRole('region', { name: 'the link' })
    expect(region.querySelector('[data-link-open-words]').textContent).toBe(`“${WORDS}”`)
    expect(region.textContent.split('read this twice.')).toHaveLength(2) // the person's words once
    expect(within(region).getByRole('button', { name: 'read it, slowpaper.example' })).toBeTruthy()
    expect(region.textContent).not.toContain('https://')
    expect(src('screens/scroll/ScrollDetail.jsx')).toMatch(/<LinkView row=\{row\} small \/>\s*<ReadIt row=\{row\} \/>/)
  })
})

describe('reading', () => {
  const options = () => browser.open.mock.calls.at(-1)[0]
  it('in the iPhone app "read it" opens Apple’s reader over the app: full screen, "done", reader mode, never a web view of ours', async () => {
    window.__nativeForTest = true
    render(<Card row={WITH} editable />)
    await act(async () => { fireEvent.click(within(card()).getByRole('button', { name: 'read it, slowpaper.example' })) })
    await waitFor(() => expect(browser.open).toHaveBeenCalledTimes(1))
    expect(options().url).toBe('https://www.slowpaper.example/essays/slow-mornings')
    expect(options().options.iOS).toEqual({ closeButtonText: 2, viewStyle: 2, animationEffect: 2, enableBarsCollapsing: true, enableReadersMode: true })
    expect(options().options.android).toEqual({ showTitle: false }) // the plugin's own defaults for the rest
    expect(browser.web).not.toHaveBeenCalled()
    expect(card()).toBeTruthy() // still on the same card
    expect(src('lib/native.js')).not.toMatch(/openInWebView\(|<iframe/)
  })
  it('47d: an address with a "#" part is opened whole, and 16px is kept clear of the rule under "read it" when "edit" is there', async () => {
    window.__nativeForTest = true
    const part = 'https://www.slowpaper.example/essays/slow-mornings#:~:text=the%20morning'
    render(<Card row={{ ...WITH, link_url: part }} editable />)
    const read = within(card()).getByRole('button', { name: 'read it, slowpaper.example' })
    await act(async () => { fireEvent.click(read) })
    await waitFor(() => expect(browser.open).toHaveBeenCalledTimes(1))
    expect(options().url).toBe(part)
    expect(read.parentElement.className).toMatch(/readTools/)
    expect(src('screens/today/OpenCard.module.css')).toMatch(/\.read\.readTools \{ padding-bottom: 16px; \}/)
    cleanup()
    render(<Card row={WITH} />)
    expect(within(card()).getByRole('button', { name: 'read it, slowpaper.example' }).parentElement.className).not.toMatch(/readTools/)
  })
  it('privacy and terms open the same way, without reader mode', async () => {
    window.__nativeForTest = true
    expect(await openPage('https://loamdaybook.com/privacy', { reader: false })).toBe(true)
    expect(options().options.iOS.enableReadersMode).toBe(false)
    expect(options().options.iOS.viewStyle).toBe(2)
    const menu = src('components/ProfileMenu.jsx')
    expect(menu).toMatch(/openPage\(e\.currentTarget\.href, \{ reader: false \}\)/)
    expect(menu.match(/onClick=\{openDoc\}/g)).toHaveLength(2)
  })
  it('on the web: a new tab that cannot reach back', async () => {
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null)
    expect(await openPage('https://slowpaper.example/a')).toBe(true)
    expect(opened).toHaveBeenCalledWith('https://slowpaper.example/a', '_blank', 'noopener,noreferrer')
    expect(browser.open).not.toHaveBeenCalled()
    opened.mockRestore()
  })
  it('only http and https; anything else opens nothing', async () => {
    window.__nativeForTest = true
    for (const bad of ['javascript:alert(1)', 'file:///etc/hosts', 'data:text/html,hi', 'loam://x', '', null, 'not an address']) expect(await openPage(bad)).toBe(false)
    expect(browser.open).not.toHaveBeenCalled()
  })
  it('a page that will not open says so, and the card stays', async () => {
    window.__nativeForTest = true
    browser.open.mockImplementation(() => Promise.reject(new Error('no')))
    render(<Card row={WITH} editable />)
    await act(async () => { fireEvent.click(within(card()).getByRole('button', { name: 'read it, slowpaper.example' })) })
    await waitFor(() => expect(within(card()).getByRole('alert').textContent).toBe(COULD_NOT_OPEN))
    expect(COULD_NOT_OPEN).toBe('couldn’t open that page.')
  })
})

describe('coming back from reading', () => {
  const hide = state => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')) }
  it('the app going to the background and coming back leaves the card open, with what was typed', () => {
    const onClose = vi.fn()
    render(<Card row={TITLE} editable onClose={onClose} />)
    fireEvent.click(within(card()).getByRole('button', { name: /words from it/ }))
    fireEvent.change(within(card()).getByLabelText('words from it'), { target: { value: 'half a line' } })
    act(() => { hide('hidden'); document.dispatchEvent(new Event('pause')) })
    act(() => { hide('visible'); document.dispatchEvent(new Event('resume')); window.dispatchEvent(new Event('focus')) })
    expect(onClose).not.toHaveBeenCalled()
    expect(card().dataset.openCard).toBe('t')
    expect(within(card()).getByLabelText('words from it').value).toBe('half a line')
  })
  it('time away reading a page never reorders Today’s wall; any other long time away still does', () => {
    let t = 0
    const keeper = createWallSeed({ now: () => t, random: (() => { let n = 0; return () => (n += 0.1) % 1 })() })
    const seed = keeper.get().seed
    // the iPhone's reader: until it says it is closed
    keeper.stay(true)
    keeper.away(); t += AWAY_MS * 3; keeper.back()
    expect(keeper.get().seed).toBe(seed)
    keeper.away(); t += AWAY_MS * 3; keeper.back()
    expect(keeper.get().seed).toBe(seed)
    keeper.stay(false)
    // a browser tab: the next time back only
    keeper.stay('once')
    keeper.away(); t += AWAY_MS * 3; keeper.back()
    expect(keeper.get().seed).toBe(seed)
    keeper.away(); t += AWAY_MS * 3; keeper.back()
    expect(keeper.get().seed).not.toBe(seed)
  })
  it('opening a page tells the wall, and the reader closing ends it', async () => {
    window.__nativeForTest = true
    const stay = vi.spyOn(wallSeed, 'stay')
    await openPage('https://slowpaper.example/a')
    expect(stay).toHaveBeenLastCalledWith(true)
    browser.listeners.browserClosed?.()
    expect(stay).toHaveBeenLastCalledWith(false)
    stay.mockRestore()
  })
})

describe('nothing of a link is written down anywhere but the row', () => {
  it('no address, title or words reached the console or Sentry in any of the above', () => {
    const all = [...said, ...reported.map(a => JSON.stringify(a))].join('\n')
    for (const secret of ['slowpaper', 'goodexits', 'plainsite', 'oldkeep', 'slow mornings', 'only needs you', 'leave a party', 'last song', 'half a line']) expect(all).not.toContain(secret)
    expect(reported).toEqual([])
    quiet.forEach(s => s.mockRestore())
  })
})
