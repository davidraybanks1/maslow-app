import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Phase 47b: adding a link. Every site, title and word here is made up.

// everything that could carry an address, a title or words off the phone is watched
const reported = []
vi.mock('@sentry/capacitor', () => {
  const note = (...a) => { reported.push(a) }
  return { captureException: note, captureMessage: note, addBreadcrumb: note, setContext: note, setExtra: note, setTag: note, withScope: () => {}, setUser: () => {} }
})
// the phone's own request and clipboard, stood in for
const http = { get: vi.fn() }
vi.mock('@capacitor/core', async orig => {
  const real = await orig()
  return { ...real, CapacitorHttp: { get: (...a) => http.get(...a) } }
})
const clip = { read: vi.fn() }
vi.mock('@capacitor/clipboard', () => ({ Clipboard: { read: (...a) => clip.read(...a) } }))

const addCapture = vi.fn(() => Promise.resolve({ data: { id: 'new' }, error: null }))
vi.mock('../../src/lib/store', () => ({
  loadCustomTags: vi.fn(() => Promise.resolve([])),
  addOwnTag: vi.fn(),
  todayKey: () => '2026-12-28',
  addCapture: (...a) => addCapture(...a),
  uploadNoteImage: vi.fn(),
  loadJournalEntries: vi.fn(() => Promise.resolve([])),
}))

const { titleFromHtml, notThePage, askable, findTitle, titleAsker, GIVE_UP_MS } = await import('../../src/lib/linkTitle')
const { addressIn, cleanQuoted, siteName, shortAddress, capturePayload, canSave, emptyDraft, restoreDraft, draftIsEmpty, normalizeUrl } = await import('../../src/lib/capture')
const { scrollChanges, applyChanges } = await import('../../src/lib/scroll')
const { readClipboard, canPaste } = await import('../../src/lib/native')
const { default: LinkFields, NOT_AN_ADDRESS, NOTHING_COPIED, PASTE_REFUSED, NO_TITLE, KEPT_NATIVE, KEPT_WEB } = await import('../../src/screens/write/LinkFields')
const { default: BloomWrite } = await import('../../src/screens/write/BloomWrite')

const said = []
beforeEach(() => {
  said.length = 0; reported.length = 0
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) vi.spyOn(console, m).mockImplementation((...a) => { said.push(a) })
  http.get.mockReset(); clip.read.mockReset(); addCapture.mockClear()
  delete window.__nativeForTest
  delete navigator.clipboard
})
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks() })
const quiet = (...secrets) => {
  const all = JSON.stringify([said, reported])
  for (const s of secrets) expect(all).not.toContain(s)
}

const page = (head, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`
const ok = (html, type = 'text/html; charset=utf-8') => ({ status: 200, headers: { 'Content-Type': type }, data: html })

describe('the title in a page', () => {
  it('og:title first, then twitter:title, then <title>', () => {
    const all = '<meta property="og:title" content="from og"><meta name="twitter:title" content="from twitter"><title>from title</title>'
    expect(titleFromHtml(page(all))).toBe('from og')
    expect(titleFromHtml(page('<title>from title</title><meta name="twitter:title" content="from twitter">'))).toBe('from twitter')
    expect(titleFromHtml(page('<title>from title</title>'))).toBe('from title')
    // an empty one says nothing: the next is read
    expect(titleFromHtml(page('<meta property="og:title" content="  "><meta name="twitter:title" content=""><title>from title</title>'))).toBe('from title')
    // (some pages write og with name=, and twitter with property=)
    expect(titleFromHtml(page('<meta name="og:title" content="og by name"><title>t</title>'))).toBe('og by name')
  })
  it('the site’s name comes off the end only when it is the page’s own og:site_name', () => {
    const site = '<meta property="og:site_name" content="Slow Paper">'
    expect(titleFromHtml(page(`${site}<title>the case for slow mornings | Slow Paper</title>`))).toBe('the case for slow mornings')
    expect(titleFromHtml(page(`${site}<title>the case for slow mornings - slow paper</title>`))).toBe('the case for slow mornings')
    // no site name given: nothing is guessed
    expect(titleFromHtml(page('<title>the case for slow mornings | Slow Paper</title>'))).toBe('the case for slow mornings | Slow Paper')
    // another name: left alone
    expect(titleFromHtml(page(`${site}<title>slow mornings - a reply</title>`))).toBe('slow mornings - a reply')
    // the title is only the site's name: kept
    expect(titleFromHtml(page(`${site}<title>Slow Paper</title>`))).toBe('Slow Paper')
  })
  it('entities are read, spaces joined, and it is 300 characters at most', () => {
    expect(titleFromHtml(page('<title>\n  salt &amp; light:   a   note &#8212; part&nbsp;one \n</title>'))).toBe('salt & light: a note — part one')
    const long = titleFromHtml(page(`<title>${'slow '.repeat(200)}</title>`))
    expect(long.length).toBeLessThanOrEqual(300)
    expect(long.startsWith('slow slow')).toBe(true)
  })
  it('no title: an empty one, a page that is only scripts, and what is not html', () => {
    expect(titleFromHtml(page('<title>   </title>'))).toBeNull()
    expect(titleFromHtml(page('<script>document.title = "made by a script"</script>', '<script>window.x = 1</script>'))).toBeNull()
    expect(titleFromHtml('')).toBeNull()
    expect(titleFromHtml(null)).toBeNull()
    expect(titleFromHtml({ title: 'an object' })).toBeNull()
  })
  it('a page that stands in front of the one asked for is no title', () => {
    for (const t of ['Just a moment...', 'Access Denied', 'Are you a robot?', 'Log in', 'Sign in to continue', 'Attention Required! | Cloudflare', '403 Forbidden', '404 Not Found']) {
      expect(titleFromHtml(page(`<title>${t}</title>`))).toBeNull()
    }
    // an article that only mentions such words is still itself
    expect(titleFromHtml(page('<title>how i learned to log in the woods</title>'))).toBe('how i learned to log in the woods')
  })
  it('markup in a title is characters: nothing is made of it and nothing runs', () => {
    window.__ran = 0
    const t = titleFromHtml(page('<meta property="og:title" content="a title <img src=x onerror=&quot;window.__ran=1&quot;>">', '<img src="x" onerror="window.__ran=1"><script>window.__ran=1</script>'))
    expect(t).toBe('a title <img src=x onerror="window.__ran=1">')
    expect(titleFromHtml(page('<title>one <img src=x onerror="window.__ran=1"> two</title>'))).toBe('one <img src=x onerror="window.__ran=1"> two')
    expect(window.__ran).toBe(0)
    // shown, it is text
    render(<p data-t="">{t}</p>)
    expect(document.querySelector('[data-t]').querySelector('img')).toBeNull()
    expect(document.querySelector('[data-t]').textContent).toBe(t)
    expect(window.__ran).toBe(0)
  })
})

describe('which addresses may be asked', () => {
  it('https only; never this phone or its network', () => {
    expect(askable('https://slowpaper.example/essays/slow-mornings')).toBe(true)
    for (const no of [
      'http://slowpaper.example/a', 'https://localhost/a', 'https://localhost:8443/', 'https://printer.local/', 'https://app.localhost/',
      'https://192.168.1.4/', 'https://10.0.0.1:8080/x', 'https://[::1]/', 'https://[fe80::1]/', 'https://2130706433/', 'https://intranet/',
      'https://user:pass@slowpaper.example/', 'ftp://slowpaper.example/', 'not an address', '', null,
    ]) expect(askable(no)).toBe(false)
  })
})

describe('asking the site', () => {
  const URL_A = 'https://slowpaper.example/essays/slow-mornings'
  it('one GET from the phone to that address, with no header of ours, and the title comes back', async () => {
    http.get.mockResolvedValue(ok(page('<title>the case for slow mornings</title>')))
    expect(await findTitle(URL_A, { native: true })).toBe('the case for slow mornings')
    expect(http.get).toHaveBeenCalledTimes(1)
    const sent = http.get.mock.calls[0][0]
    expect(sent.url).toBe(URL_A)
    expect(sent.headers).toBeUndefined()
    expect(sent.data).toBeUndefined()
    expect(sent.params).toBeUndefined()
    expect(sent).toMatchObject({ responseType: 'text', disableRedirects: true, connectTimeout: 8000, readTimeout: 8000 })
    quiet('slowpaper', 'slow mornings')
  })
  it('nothing is asked on the web, or for http, localhost, a .local name or an IP address', async () => {
    http.get.mockResolvedValue(ok(page('<title>t</title>')))
    expect(await findTitle(URL_A, { native: false })).toBeNull()
    expect(await findTitle(URL_A)).toBeNull() // (this is not the iPhone app)
    for (const u of ['http://slowpaper.example/a', 'https://localhost/a', 'https://kitchen.local/a', 'https://192.168.0.9/a']) expect(await findTitle(u, { native: true })).toBeNull()
    expect(http.get).not.toHaveBeenCalled()
  })
  it('a 404, a refusal, and an answer that is not html are no title', async () => {
    http.get.mockResolvedValueOnce({ status: 404, headers: { 'content-type': 'text/html' }, data: page('<title>a real-looking title</title>') })
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    http.get.mockResolvedValueOnce({ status: 403, headers: {}, data: page('<title>Access Denied</title>') })
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    http.get.mockResolvedValueOnce(ok('{"title":"from json"}', 'application/json'))
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    http.get.mockResolvedValueOnce(ok('%PDF-1.7 <title>in a file</title>', 'application/pdf'))
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    http.get.mockResolvedValueOnce(ok({ title: 'parsed json' }))
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    http.get.mockRejectedValueOnce(new Error('no network'))
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    quiet('slowpaper')
  })
  it('a redirect is followed only to an address that may itself be asked', async () => {
    http.get.mockResolvedValueOnce({ status: 301, headers: { Location: 'https://www.slowpaper.example/essays/slow-mornings' }, data: '' })
    http.get.mockResolvedValueOnce(ok(page('<title>the case for slow mornings</title>')))
    expect(await findTitle(URL_A, { native: true })).toBe('the case for slow mornings')
    expect(http.get.mock.calls.map(c => c[0].url)).toEqual([URL_A, 'https://www.slowpaper.example/essays/slow-mornings'])
    http.get.mockReset()
    for (const to of ['http://slowpaper.example/a', 'https://192.168.1.1/admin', 'https://localhost/x']) {
      http.get.mockResolvedValueOnce({ status: 302, headers: { location: to }, data: '' })
      expect(await findTitle(URL_A, { native: true })).toBeNull()
    }
    expect(http.get).toHaveBeenCalledTimes(3)
    // round and round: given up on
    http.get.mockReset()
    http.get.mockResolvedValue({ status: 302, headers: { location: '/again' }, data: '' })
    expect(await findTitle(URL_A, { native: true })).toBeNull()
    expect(http.get.mock.calls.length).toBeLessThanOrEqual(4)
  })
  it('gives up after 8 seconds', async () => {
    vi.useFakeTimers()
    expect(GIVE_UP_MS).toBe(8000)
    http.get.mockReturnValue(new Promise(() => {}))
    let out = 'waiting'
    findTitle(URL_A, { native: true }).then(t => { out = t })
    await vi.advanceTimersByTimeAsync(7900)
    expect(out).toBe('waiting')
    await vi.advanceTimersByTimeAsync(200)
    expect(out).toBeNull()
  })
  it('each address is asked once, however often it comes up', async () => {
    http.get.mockResolvedValue(ok(page('<title>a title</title>')))
    const ask = titleAsker({ native: true })
    expect(await ask(URL_A)).toBe('a title')
    expect(await ask(URL_A)).toBe('a title')
    await ask('https://goodexits.example/party')
    expect(http.get.mock.calls.map(c => c[0].url)).toEqual([URL_A, 'https://goodexits.example/party'])
  })
})

describe('what was copied', () => {
  it('an address, an address inside a sentence, and no address', () => {
    expect(addressIn('https://slowpaper.example/essays/slow-mornings')).toBe('https://slowpaper.example/essays/slow-mornings')
    expect(addressIn('  slowpaper.example/essays/slow-mornings \n')).toBe('https://slowpaper.example/essays/slow-mornings')
    expect(addressIn('read this one (https://slowpaper.example/essays/slow-mornings). it is good')).toBe('https://slowpaper.example/essays/slow-mornings')
    expect(addressIn('she said: “see goodexits.example/party, it helped.”')).toBe('https://goodexits.example/party')
    expect(addressIn('<https://slowpaper.example/a?b=1&c=2#top>')).toBe('https://slowpaper.example/a?b=1&c=2#top')
    for (const none of ['a line with no address in it. e.g. this one, etc.', 'someone@example.test', 'file:///etc/hosts', 'javascript:alert(1)', '', '   ', null, undefined, 42]) expect(addressIn(none)).toBeNull()
  })
  it('on the web the browser’s own clipboard, only when asked; an empty one and a refusal are told apart', async () => {
    expect(canPaste()).toBe(false) // no clipboard here: no button
    const readText = vi.fn()
    navigator.clipboard = { readText }
    expect(canPaste()).toBe(true)
    expect(readText).not.toHaveBeenCalled()
    readText.mockResolvedValueOnce('slowpaper.example/a')
    expect(await readClipboard()).toEqual({ text: 'slowpaper.example/a' })
    readText.mockResolvedValueOnce('   ')
    expect(await readClipboard()).toEqual({ error: 'empty' })
    readText.mockRejectedValueOnce(Object.assign(new Error('Read permission denied.'), { name: 'NotAllowedError' }))
    expect(await readClipboard()).toEqual({ error: 'refused' })
    quiet('slowpaper')
  })
  it('in the iPhone app the phone’s clipboard; a picture or nothing copied is "empty"', async () => {
    window.__nativeForTest = true
    expect(canPaste()).toBe(true)
    clip.read.mockResolvedValueOnce({ type: 'text/plain', value: 'https://slowpaper.example/a' })
    expect(await readClipboard()).toEqual({ text: 'https://slowpaper.example/a' })
    clip.read.mockResolvedValueOnce({ type: 'image/png', value: 'data:image/png;base64,AAAA' })
    expect(await readClipboard()).toEqual({ error: 'empty' })
    clip.read.mockRejectedValueOnce(new Error('There is no data on the clipboard'))
    expect(await readClipboard()).toEqual({ error: 'empty' })
    clip.read.mockRejectedValueOnce(new Error('not allowed'))
    expect(await readClipboard()).toEqual({ error: 'refused' })
  })
})

describe('what a link saves', () => {
  const base = { ...emptyDraft(), kind: 'link', linkUrl: 'slowpaper.example/essays/slow-mornings' }
  it('the address alone is enough; each thing added goes to its own column', () => {
    expect(canSave(base)).toBe(true)
    expect(capturePayload(base)).toEqual({ entry: '', kind: 'link', link_url: 'https://slowpaper.example/essays/slow-mornings' })
    expect(capturePayload({ ...base, linkTitle: '  the case for\n slow   mornings ' })).toEqual({ entry: '', kind: 'link', link_url: 'https://slowpaper.example/essays/slow-mornings', link_title: 'the case for slow mornings' })
    expect(capturePayload({ ...base, quotedText: 'the morning does not need you to win it.' })).toMatchObject({ entry: '', quoted_text: 'the morning does not need you to win it.' })
    expect(capturePayload({ ...base, text: 'my own words about it' })).toMatchObject({ entry: 'my own words about it' })
    const all = capturePayload({ ...base, linkTitle: 'a title', quotedText: 'words from it', text: 'my words', onToday: true, needId: 'rest', custom: 'mornings', anchor: true })
    expect(all).toEqual({ entry: 'my words', kind: 'link', link_url: 'https://slowpaper.example/essays/slow-mornings', link_title: 'a title', quoted_text: 'words from it', on_today: true, need_id: 'rest', custom: 'mornings', anchor: true })
    // nothing else is ever written: no site name, no picture, no flag of the form's own
    expect(Object.keys(all).sort()).toEqual(['anchor', 'custom', 'entry', 'kind', 'link_title', 'link_url', 'need_id', 'on_today', 'quoted_text'])
    expect(canSave({ ...base, linkUrl: 'not an address', linkTitle: 'a title', quotedText: 'words' })).toBe(false)
  })
  it('quote marks pasted round the whole of the words come off; ones inside stay; 2000 characters at most', () => {
    expect(cleanQuoted('“the morning does not need you to win it.”')).toBe('the morning does not need you to win it.')
    expect(cleanQuoted('  "plain marks"  ')).toBe('plain marks')
    expect(cleanQuoted('‘single’')).toBe('single')
    expect(cleanQuoted('she said “wait” and left')).toBe('she said “wait” and left')
    expect(cleanQuoted('“one” and “two”')).toBe('“one” and “two”')
    expect(cleanQuoted('"')).toBe('"')
    expect(cleanQuoted('x'.repeat(2500))).toHaveLength(2000)
    expect(cleanQuoted(null)).toBe('')
    expect(capturePayload({ ...base, quotedText: '“kept without its marks”' }).quoted_text).toBe('kept without its marks')
  })
  it('the site is worked out from the address, never stored', () => {
    expect(siteName('https://www.slowpaper.example/essays/slow-mornings')).toBe('slowpaper.example')
    expect(siteName('GoodExits.example/party?x=1')).toBe('goodexits.example')
    expect(siteName('')).toBe('')
    expect(siteName('nonsense')).toBe('')
    expect(shortAddress('https://www.slowpaper.example/essays/slow-mornings/')).toBe('slowpaper.example/essays/slow-mornings')
  })
  it('the draft holds the new fields, and an older draft reads as it did', () => {
    const d = restoreDraft({ kind: 'link', linkUrl: 'https://slowpaper.example/a', linkTitle: 't', quotedText: 'w', text: 'mine', linkSet: true, linkTitleFound: 't', junk: 1 })
    expect(d).toMatchObject({ kind: 'link', linkUrl: 'https://slowpaper.example/a', linkTitle: 't', quotedText: 'w', text: 'mine', linkSet: true, linkTitleFound: 't' })
    expect(d).not.toHaveProperty('junk')
    // from before this phase: its own line and the picture it chose are kept
    const old = restoreDraft({ kind: 'link', linkUrl: 'slowpaper.example/a', linkTitle: 'my own line about it', imageUrl: 'u/p.jpg' })
    expect(old).toMatchObject({ linkTitle: 'my own line about it', imageUrl: 'u/p.jpg', quotedText: '', linkSet: false })
    expect(capturePayload(old)).toMatchObject({ link_title: 'my own line about it', image_url: 'u/p.jpg' })
    expect(capturePayload(old)).not.toHaveProperty('quoted_text')
    // "set" with an address that is not one: not set
    expect(restoreDraft({ kind: 'link', linkUrl: 'nope', linkSet: true }).linkSet).toBe(false)
    expect(draftIsEmpty({ ...emptyDraft(), kind: 'link', quotedText: 'only words' })).toBe(false)
    expect(draftIsEmpty({ ...emptyDraft(), kind: 'link' })).toBe(true)
  })
  it('editing: words from it are a change like any other, cleaned the same way', () => {
    const row = { id: 'l1', kind: 'link', link_url: 'https://slowpaper.example/a', link_title: 'my own line', entry: '', quoted_text: null, image_url: 'u/p.jpg' }
    expect(scrollChanges(row, { text: '', linkTitle: 'my own line', quotedText: '' })).toEqual({})
    const c = scrollChanges(row, { text: 'mine', linkTitle: 'a better title', quotedText: '“words from it”' })
    expect(c).toEqual({ text: 'mine', linkTitle: 'a better title', quotedText: 'words from it' })
    const next = applyChanges(row, c)
    expect(next).toMatchObject({ entry: 'mine', link_title: 'a better title', quoted_text: 'words from it', image_url: 'u/p.jpg', link_url: row.link_url })
    expect(scrollChanges(next, { quotedText: '  ' })).toEqual({ quotedText: null })
    // another kind's form never sends it
    expect(scrollChanges({ id: 'q', kind: 'quote', entry: 'x', quoted_text: 'old' }, { text: 'x' })).toEqual({})
  })
})

// ── the form ──
let latest = null
function Form({ initial, native, ask }) {
  const [draft, setDraft] = useState(initial)
  latest = draft
  return <LinkFields draft={draft} set={patch => setDraft(d => ({ ...d, ...patch }))} native={native} ask={ask} />
}
const start = { ...emptyDraft(), kind: 'link' }
const form = (props = {}) => render(<Form initial={props.initial || start} native={props.native ?? true} ask={props.ask} />)
const address = () => screen.queryByLabelText('the address')
const title = () => screen.getByLabelText('title')
const leaveWith = async value => {
  fireEvent.change(address(), { target: { value } })
  await act(async () => { fireEvent.blur(address()) })
}
const deferred = () => { let done; const p = new Promise(r => { done = r }); return { p, done } }

describe('the form: the address first', () => {
  it('one field and "paste", and nothing else until there is an address', () => {
    navigator.clipboard = { readText: vi.fn() }
    form()
    expect(address().getAttribute('placeholder')).toBe('paste or type it')
    expect(screen.getByRole('button', { name: 'paste' })).toBeTruthy()
    expect(screen.queryByLabelText('title')).toBeNull()
    expect(screen.queryByLabelText('words from it (optional)')).toBeNull()
    expect(screen.queryByRole('button', { name: /open the page/ })).toBeNull()
    // the clipboard is not read by opening
    expect(navigator.clipboard.readText).not.toHaveBeenCalled()
    expect(document.querySelector('[data-link-kept]').textContent).toBe(KEPT_NATIVE)
    expect(document.body.textContent).not.toMatch(/never opens the page|your line/)
  })
  it('on the web it says only what is added is kept, and "paste" is hidden where there is no clipboard', () => {
    form({ native: false })
    expect(document.querySelector('[data-link-kept]').textContent).toBe(KEPT_WEB)
    expect(screen.queryByRole('button', { name: 'paste' })).toBeNull()
  })
  it('paste: an address inside what was copied becomes the address, and the rest appears', async () => {
    const ask = vi.fn(() => Promise.resolve('the case for slow mornings'))
    navigator.clipboard = { readText: vi.fn(() => Promise.resolve('read this: https://slowpaper.example/essays/slow-mornings, it is good')) }
    form({ ask })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'paste' })) })
    expect(address()).toBeNull()
    expect(document.querySelector('[data-link-address]').textContent).toBe('slowpaper.example/essays/slow-mornings')
    expect(latest).toMatchObject({ linkUrl: 'https://slowpaper.example/essays/slow-mornings', linkSet: true })
    await waitFor(() => expect(title().value).toBe('the case for slow mornings'))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenCalledWith('https://slowpaper.example/essays/slow-mornings')
    expect(screen.getByLabelText('words from it (optional)').getAttribute('maxLength')).toBe('2000')
    expect(screen.getByRole('button', { name: /your own words/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /open the page/ })).toBeTruthy()
    quiet('slowpaper', 'slow mornings')
  })
  it('paste with no address, with nothing copied, and refused: each says so, plainly, and nothing changes', async () => {
    const readText = vi.fn()
    navigator.clipboard = { readText }
    form()
    for (const [given, words] of [[() => Promise.resolve('a line with no address in it'), NOT_AN_ADDRESS], [() => Promise.resolve(''), NOTHING_COPIED], [() => Promise.reject(new Error('denied')), PASTE_REFUSED]]) {
      readText.mockImplementationOnce(given)
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'paste' })) })
      expect(screen.getByRole('status').textContent).toBe(words)
      expect(address()).toBeTruthy()
      expect(latest.linkSet).toBe(false)
    }
    expect(NOT_AN_ADDRESS).toBe('that isn’t a web address.')
    // typing takes the message away
    fireEvent.change(address(), { target: { value: 's' } })
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('typed: nothing is asked on each key, once when the field is left; Enter leaves it too', async () => {
    const ask = vi.fn(() => Promise.resolve(null))
    form({ ask })
    for (const v of ['s', 'slowpaper.ex', 'slowpaper.example', 'slowpaper.example/a']) fireEvent.change(address(), { target: { value: v } })
    expect(ask).not.toHaveBeenCalled()
    await act(async () => { fireEvent.keyDown(address(), { key: 'Enter' }) })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(latest).toMatchObject({ linkUrl: 'https://slowpaper.example/a', linkSet: true })
  })
  it('left with something that is not an address: it says so, and stays', async () => {
    const ask = vi.fn()
    form({ ask })
    await leaveWith('not an address')
    expect(screen.getByRole('status').textContent).toBe(NOT_AN_ADDRESS)
    expect(address().value).toBe('not an address')
    expect(ask).not.toHaveBeenCalled()
    // left empty: nothing is said
    await leaveWith('')
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('pasted into the field itself: the address in it', async () => {
    const ask = vi.fn(() => Promise.resolve(null))
    form({ ask })
    await act(async () => { fireEvent.paste(address(), { clipboardData: { getData: () => 'see goodexits.example/party today' } }) })
    expect(latest).toMatchObject({ linkUrl: 'https://goodexits.example/party', linkSet: true })
    expect(ask).toHaveBeenCalledTimes(1)
  })
})

describe('the form: the title', () => {
  it('while it looks the field says so and can be typed in at once; a typed title is never replaced', async () => {
    const d = deferred()
    form({ ask: () => d.p })
    await leaveWith('slowpaper.example/a')
    expect(title().getAttribute('placeholder')).toBe('looking for the title…')
    expect(title().disabled).toBe(false)
    fireEvent.change(title(), { target: { value: 'my own title' } })
    await act(async () => { d.done('the page’s title') })
    expect(title().value).toBe('my own title')
    expect(latest.linkTitle).toBe('my own title')
    expect(title().getAttribute('placeholder')).toBe('')
  })
  it('none found: said politely, not as an error; the field is simply empty', async () => {
    form({ ask: () => Promise.resolve(null) })
    await leaveWith('slowpaper.example/a')
    const note = await screen.findByText(NO_TITLE)
    expect(note.getAttribute('role')).toBe('status')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(NO_TITLE).toBe('no title found. add your own.')
    fireEvent.change(title(), { target: { value: 'mine' } })
    expect(screen.queryByText(NO_TITLE)).toBeNull()
  })
  it('an answer for an address that has since changed is dropped', async () => {
    const first = deferred()
    const second = deferred()
    const ask = vi.fn(url => (url.includes('slowpaper') ? first.p : second.p))
    form({ ask })
    await leaveWith('slowpaper.example/a')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'change the address' })) })
    expect(address().value).toBe('https://slowpaper.example/a')
    // the old answer arrives while the address is being changed: dropped
    await act(async () => { first.done('the first page’s title') })
    expect(latest.linkTitle).toBe('')
    await leaveWith('goodexits.example/party')
    await act(async () => { second.done('how to leave a party early and well') })
    expect(title().value).toBe('how to leave a party early and well')
    expect(ask).toHaveBeenCalledTimes(2)
  })
  it('a title that was found goes with its address; one that was typed stays through a change', async () => {
    const ask = vi.fn(url => Promise.resolve(url.includes('slowpaper') ? 'the case for slow mornings' : 'how to leave a party early and well'))
    form({ ask })
    await leaveWith('slowpaper.example/a')
    await waitFor(() => expect(title().value).toBe('the case for slow mornings'))
    fireEvent.change(screen.getByLabelText('words from it (optional)'), { target: { value: 'words i am keeping' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'change the address' })) })
    await leaveWith('goodexits.example/party')
    await waitFor(() => expect(title().value).toBe('how to leave a party early and well'))
    // (what was typed is still there)
    expect(screen.getByLabelText('words from it (optional)').value).toBe('words i am keeping')
    fireEvent.change(title(), { target: { value: 'my own title' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'change the address' })) })
    await leaveWith('slowpaper.example/a')
    expect(title().value).toBe('my own title')
    expect(ask).toHaveBeenCalledTimes(2) // nothing asked when the title is the person's own
  })
  it('the same address left twice is asked once', async () => {
    http.get.mockResolvedValue(ok(page('<title></title>')))
    window.__nativeForTest = true
    form({ native: true })
    await leaveWith('slowpaper.example/a')
    await screen.findByText(NO_TITLE)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'change the address' })) })
    await act(async () => { fireEvent.blur(address()) })
    expect(http.get).toHaveBeenCalledTimes(1)
  })
  it('on the web nothing is asked: the field is simply empty', async () => {
    const ask = vi.fn()
    form({ native: false, ask })
    await leaveWith('slowpaper.example/a')
    expect(ask).not.toHaveBeenCalled()
    expect(http.get).not.toHaveBeenCalled()
    expect(title().value).toBe('')
    expect(title().getAttribute('placeholder')).toBe('')
    expect(screen.queryByText(NO_TITLE)).toBeNull()
  })
  it('a title with markup in it shows as text', async () => {
    form({ ask: () => Promise.resolve('a title <img src=x onerror="window.__ran=1">') })
    window.__ran = 0
    await leaveWith('slowpaper.example/a')
    await waitFor(() => expect(title().value).toContain('<img'))
    expect(document.querySelector('[data-link-fields] img')).toBeNull()
    expect(window.__ran).toBe(0)
  })
})

describe('the form: the rest', () => {
  it('"+ your own words" opens a field; a draft that has some opens with it', async () => {
    form({ ask: () => Promise.resolve(null) })
    await leaveWith('slowpaper.example/a')
    expect(screen.queryByLabelText('your own words')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /your own words/ }))
    fireEvent.change(screen.getByLabelText('your own words'), { target: { value: 'what i think of it' } })
    expect(latest.text).toBe('what i think of it')
    cleanup()
    form({ initial: { ...start, linkUrl: 'https://slowpaper.example/a', linkSet: true, text: 'kept from before', quotedText: 'and these' } })
    expect(screen.getByLabelText('your own words').value).toBe('kept from before')
    expect(screen.getByLabelText('words from it (optional)').value).toBe('and these')
  })
  it('a draft reopened is where it was left, and nothing is asked by opening it', () => {
    const ask = vi.fn()
    form({ ask, initial: { ...start, linkUrl: 'https://slowpaper.example/a', linkSet: true, linkTitle: '' } })
    expect(document.querySelector('[data-link-address]').textContent).toBe('slowpaper.example/a')
    expect(ask).not.toHaveBeenCalled()
  })
})

describe('the sheet: "a link"', () => {
  const STATE = { userId: 'u-1', canvas: { rest: 'nourishment' }, customNeeds: [], moods: [], checkins: {} }
  const mount = () => render(<MemoryRouter><BloomWrite state={STATE} variant="sheet" preset={{ kind: 'link', onToday: false, needId: null }} onClose={() => {}} /></MemoryRouter>)
  it('before an address: the heading, the field, the chips to something else, and "keep it" off; no picture is offered', () => {
    mount()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('a link')
    expect(screen.getByRole('button', { name: /^close/ }).textContent).toBe('close ×')
    expect(screen.getByRole('button', { name: 'keep it' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: '+ photo' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ words' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'on today' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/preview image|choose one/)
  })
  it('with an address: "keep it" works whatever else is empty, the chips to something else are gone, the tags are there', async () => {
    mount()
    const field = screen.getByLabelText('the address')
    fireEvent.change(field, { target: { value: 'slowpaper.example/essays/slow-mornings' } })
    await act(async () => { fireEvent.blur(field) })
    expect(screen.queryByRole('button', { name: '+ photo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'on today' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'keep it' }).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toEqual({ entry: '', kind: 'link', link_url: 'https://slowpaper.example/essays/slow-mornings' })
  })
  it('everything typed is kept through a close: the draft holds the new fields', async () => {
    const first = mount()
    const field = screen.getByLabelText('the address')
    fireEvent.change(field, { target: { value: 'slowpaper.example/a' } })
    await act(async () => { fireEvent.blur(field) })
    fireEvent.change(screen.getByLabelText('title'), { target: { value: 'a title i typed' } })
    fireEvent.change(screen.getByLabelText('words from it (optional)'), { target: { value: '“words from it”' } })
    fireEvent.click(screen.getByRole('button', { name: /your own words/ }))
    fireEvent.change(screen.getByLabelText('your own words'), { target: { value: 'my words' } })
    first.unmount()
    mount()
    expect(document.querySelector('[data-link-address]').textContent).toBe('slowpaper.example/a')
    expect(screen.getByLabelText('title').value).toBe('a title i typed')
    expect(screen.getByLabelText('words from it (optional)').value).toBe('“words from it”')
    expect(screen.getByLabelText('your own words').value).toBe('my words')
    fireEvent.click(screen.getByRole('button', { name: 'keep it' }))
    await waitFor(() => expect(addCapture).toHaveBeenCalled())
    expect(addCapture.mock.calls[0][3]).toEqual({ entry: 'my words', kind: 'link', link_url: 'https://slowpaper.example/a', link_title: 'a title i typed', quoted_text: 'words from it' })
    quiet('slowpaper', 'a title i typed', 'words from it', 'my words')
  })
})

// Phase 47d: small fixes
describe('47d: an address that ends in a bracket or a mark', () => {
  it('the whole of what was pasted is an address: kept exactly, whatever it ends in', () => {
    expect(addressIn('https://en.wikipedia.org/wiki/Loam_(disambiguation)')).toBe('https://en.wikipedia.org/wiki/Loam_(disambiguation)')
    expect(addressIn('  https://en.wikipedia.org/wiki/Loam_(disambiguation)\n')).toBe('https://en.wikipedia.org/wiki/Loam_(disambiguation)')
    expect(addressIn('https://slowpaper.example/essays/what-now!')).toBe('https://slowpaper.example/essays/what-now!')
    expect(addressIn('https://slowpaper.example/essays/v1.')).toBe('https://slowpaper.example/essays/v1.')
    expect(addressIn('https://slowpaper.example/essays/')).toBe('https://slowpaper.example/essays/')
    expect(addressIn('slowpaper.example/essays/a_(b)')).toBe('https://slowpaper.example/essays/a_(b)')
    expect(addressIn('https://slowpaper.example/a)')).toBe('https://slowpaper.example/a)')
  })
  it('inside a sentence a closing bracket comes off only when its opening one is not in the address', () => {
    expect(addressIn('read this (https://a.com/b) now')).toBe('https://a.com/b')
    expect(addressIn('(see https://en.wikipedia.org/wiki/Loam_(soil))')).toBe('https://en.wikipedia.org/wiki/Loam_(soil)')
    expect(addressIn('see https://en.wikipedia.org/wiki/Loam_(soil). it is good')).toBe('https://en.wikipedia.org/wiki/Loam_(soil)')
    expect(addressIn('it is at https://slowpaper.example/essays/ now')).toBe('https://slowpaper.example/essays/')
    expect(addressIn('is it https://slowpaper.example/essays/what-now?!')).toBe('https://slowpaper.example/essays/what-now')
    expect(addressIn('[see goodexits.example/party_(early)]')).toBe('https://goodexits.example/party_(early)')
    expect(addressIn('one [https://slowpaper.example/a[1]] two')).toBe('https://slowpaper.example/a[1]')
  })
})

describe('47d: the "#" part is never asked for', () => {
  const PART = 'https://slowpaper.example/essays/slow-mornings#the-second-hour'
  const MARKED = 'https://slowpaper.example/essays/slow-mornings#:~:text=the%20morning'
  it('the first request leaves it off', async () => {
    for (const url of [PART, MARKED, 'https://slowpaper.example/essays/slow-mornings#']) {
      http.get.mockReset()
      http.get.mockResolvedValue(ok(page('<title>the case for slow mornings</title>')))
      expect(await findTitle(url, { native: true })).toBe('the case for slow mornings')
      expect(http.get.mock.calls.map(c => c[0].url)).toEqual(['https://slowpaper.example/essays/slow-mornings'])
    }
    // what comes after "?" is part of the page and stays
    http.get.mockReset()
    http.get.mockResolvedValue(ok(page('<title>t</title>')))
    await findTitle('https://slowpaper.example/a?b=1&c=2#top', { native: true })
    expect(http.get.mock.calls[0][0].url).toBe('https://slowpaper.example/a?b=1&c=2')
  })
  it('and so does each request after a redirect', async () => {
    http.get.mockReset()
    http.get.mockResolvedValueOnce({ status: 301, headers: { Location: 'https://www.slowpaper.example/essays/slow-mornings#top' }, data: '' })
    http.get.mockResolvedValueOnce({ status: 302, headers: { location: '/essays/slow-mornings/#:~:text=the%20morning' }, data: '' })
    http.get.mockResolvedValueOnce(ok(page('<title>the case for slow mornings</title>')))
    expect(await findTitle(PART, { native: true })).toBe('the case for slow mornings')
    const asked = http.get.mock.calls.map(c => c[0].url)
    expect(asked).toEqual(['https://slowpaper.example/essays/slow-mornings', 'https://www.slowpaper.example/essays/slow-mornings', 'https://www.slowpaper.example/essays/slow-mornings/'])
    for (const a of asked) expect(a).not.toContain('#')
  })
  it('what is kept is the whole address: pasted, set, asked about by its whole self, and saved', async () => {
    expect(addressIn(MARKED)).toBe(MARKED)
    expect(normalizeUrl(PART)).toBe(PART)
    expect(capturePayload({ ...emptyDraft(), kind: 'link', linkUrl: PART, linkSet: true }).link_url).toBe(PART)
    expect(capturePayload({ ...emptyDraft(), kind: 'link', linkUrl: MARKED, linkSet: true }).link_url).toBe(MARKED)
    http.get.mockReset()
    http.get.mockResolvedValue(ok(page('<title>the case for slow mornings</title>')))
    form({ ask: titleAsker({ native: true }) })
    await leaveWith(PART)
    await waitFor(() => expect(title().value).toBe('the case for slow mornings'))
    expect(latest.linkUrl).toBe(PART)
    expect(http.get.mock.calls.map(c => c[0].url)).toEqual(['https://slowpaper.example/essays/slow-mornings'])
    quiet('slowpaper', 'slow mornings')
  })
})

describe('47d: a real title is not taken for a blocked page', () => {
  const titled = t => titleFromHtml(page(`<title>${t}</title>`))
  it('a title that only has such a word in it is kept', () => {
    for (const t of ['The Forbidden City at dawn', 'Error is how we learn', 'Sign in the window', '401 days of walking', 'Why captcha is dying', 'Not found: the year i stopped looking for a plan', 'A sign in the road | Slow Paper', 'Access denied, and what came after']) expect(titled(t)).toBe(t)
  })
  it('the phrase alone, or with a separator and a site’s name before or after it, is dropped', () => {
    for (const t of [
      'Access Denied', '403 Forbidden', 'Just a moment...', 'Attention Required! | Cloudflare', 'Log in | Site', 'Login - Site', 'Are you a robot?', '404 Not Found',
      'Site · Sign in', 'Site: Log in', 'Sign in to continue', 'Page not found - Slow Paper', 'Error', 'Sign in to Slow Paper · Slow Paper',
    ]) expect(titled(t)).toBeNull()
    expect(notThePage('just a moment…')).toBe(true)
    expect(notThePage('the case for slow mornings')).toBe(false)
  })
})

describe('47d: the privacy line is on the first step only', () => {
  it('under the address, and gone once there is one', async () => {
    form({ ask: () => Promise.resolve(null) })
    expect(document.querySelector('[data-link-fields="address"] [data-link-kept]').textContent).toBe(KEPT_NATIVE)
    await leaveWith('slowpaper.example/a')
    expect(document.querySelector('[data-link-fields="rest"]')).toBeTruthy()
    expect(document.querySelector('[data-link-kept]')).toBeNull()
    expect(document.body.textContent).not.toContain(KEPT_NATIVE)
    // back to the first step: it is there again
    fireEvent.click(screen.getByRole('button', { name: 'change the address' }))
    expect(document.querySelector('[data-link-kept]').textContent).toBe(KEPT_NATIVE)
  })
  it('the same on the web', async () => {
    form({ native: false })
    expect(document.querySelector('[data-link-kept]').textContent).toBe(KEPT_WEB)
    await leaveWith('slowpaper.example/a')
    expect(document.querySelector('[data-link-kept]')).toBeNull()
  })
})
