/**
 * Phase 51: roses.
 *
 * A rose on Today's wall is its card, exactly what that bloom would be, and
 * under it a red foot, 30px. Waiting: solid red, the rose in white. Read:
 * the foot empties to the ground with a red outline, "read" at the left, the
 * rose in red, and stripes go over the card but under its words.
 *
 * Every kind and every background, waiting and read, on a phone at 320 and
 * 393 and in the desktop's sidebar at 360 and 400. Contrast is measured.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js, and a
 * few made-up rows of this file's own). Nothing typed or shown is ever logged.
 */

import { inflateSync } from 'node:zlib'
import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, jrow, PICTURE, UID } from './lib/phoneSample.js'
import { SCENES } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 120_000, mode: 'parallel' })

const photo = { kind: 'photo', entry: '', image_url: PICTURE, image_w: 600, image_h: 400 }
const sound = { kind: 'sound', audio_path: `${UID}/made-up.m4a`, audio_ms: 9000, audio_peaks: Array.from({ length: 48 }, (_, i) => 20 + ((i * 37) % 70)) }
const rose = (id, d, more) => jrow(id, d, 9, { anchor: true, ...more })
// three walls of five (a day shows five at most): every kind, every background
const WALLS = {
  light: [
    rose('r-plain', 20, { kind: 'entry', entry: 'made-up words on the ground.' }),
    rose('r-white', 21, { kind: 'entry', entry: 'made-up words on white.', tile_bg: 'white' }),
    rose('r-pink', 22, { kind: 'entry', entry: 'made-up words on pink.', tile_bg: 'pink' }),
    rose('r-blue', 23, { kind: 'entry', entry: 'made-up words on blue.', tile_bg: 'blue' }),
    rose('r-gold', 24, { kind: 'entry', entry: 'made-up words on gold.', tile_bg: 'gold' }),
  ],
  dark: [
    rose('r-sage', 20, { kind: 'entry', entry: 'made-up words on sage.', tile_bg: 'sage' }),
    rose('r-green', 21, { kind: 'entry', entry: 'made-up words on deep green.', tile_bg: 'green' }),
    rose('r-ink', 22, { kind: 'entry', entry: 'made-up words on ink.', tile_bg: 'ink' }),
    rose('r-quote', 23, { kind: 'quote', entry: 'a made-up quote to read again.' }),
    rose('r-quote-pink', 24, { kind: 'quote', entry: 'a made-up quote on pink.', tile_bg: 'pink' }),
  ],
  kinds: [
    rose('r-photo', 20, photo),
    rose('r-link', 21, { kind: 'link', entry: '', link_url: 'https://roses.example/one', link_title: 'a made-up page to read again' }),
    rose('r-sound', 22, { ...sound, entry: 'a made-up line of its own.' }),
    rose('r-sound-gold', 23, { ...sound, entry: '', tile_bg: 'gold' }),
    rose('r-line', 24, { kind: null, entry: 'a made-up line that was written on the page and is a rose now, long enough to be cut.' }),
  ],
  long: [
    rose('r-long', 20, { kind: 'entry', entry: 'a made-up long entry. '.repeat(12) }),
    rose('r-link-words', 21, { kind: 'link', entry: '', link_url: 'https://roses.example/two', link_title: 'another made-up page', quoted_text: 'made-up words kept from the page.' }),
    rose('r-sound-plain', 22, sound),
    rose('r-green-quote', 23, { kind: 'quote', entry: 'a made-up quote on deep green.', tile_bg: 'green' }),
    rose('r-short', 24, { kind: 'entry', entry: 'begin.', tile_bg: 'blue' }),
  ],
}
const wallOf = name => ({ journal: WALLS[name], drop: ['b-anchor'] })
// phones, and a desktop whose sidebar is that wide (360 under 1100, else 400)
const SIZES = [['320', 320, 568], ['393', 393, 852], ['sidebar 360', 1000, 800], ['sidebar 400', 1440, 900]]

const ready = async (page, path = '/today') => {
  await page.goto(path)
  await page.waitForSelector('[data-rose]')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}
// what there is to know about every rose's tile, measured in the page
const measure = page => page.evaluate(() => {
  const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[, /]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] } }
  const over = (top, a, under) => ({ r: top.r * a + under.r * (1 - a), g: top.g * a + under.g * (1 - a), b: top.b * a + under.b * (1 - a) })
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
  // the part of the window the wall is seen through (the phone, or the sidebar)
  const scroller = (() => { for (let p = document.querySelector('[data-wall-id]'); p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p } return document.documentElement })()
  const view = scroller === document.documentElement ? { left: 0, right: window.innerWidth } : box(scroller)
  return [...document.querySelectorAll('[data-wall-id]')].filter(el => el.querySelector('[data-rose]')).map(cell => {
    const tile = cell.querySelector('[data-rose]')
    const button = tile.querySelector('button')
    const foot = tile.querySelector('[data-rose-foot]')
    const mark = foot.querySelector('[data-bloom-mark]')
    const read = foot.querySelector('[data-rose-read]')
    const stripes = tile.querySelector('[data-rose-stripes]')
    const ground = rgb(getComputedStyle(tile).backgroundColor)
    const alphas = [...new Set([...getComputedStyle(stripes).backgroundImage.matchAll(/rgba\(246, 245, 240, ([\d.]+)\)/g)].map(m => Number(m[1])))]
    const shown = Number(getComputedStyle(stripes).opacity)
    // the words drawn above the stripes: against the card under each stripe
    const words = [...tile.querySelectorAll('[class*="tileText"], [class*="soundLine"]')].map(el => {
      const s = getComputedStyle(el)
      const ink = rgb(s.color)
      const o = Number(s.opacity)
      const worst = Math.min(...(shown ? alphas : [0]).map(a => { const under = over({ r: 246, g: 245, b: 240 }, a * shown, ground); return ratio(over(ink, o, under), under) }))
      return { opacity: o, contrast: Math.round(worst * 100) / 100, z: s.zIndex, size: parseFloat(s.fontSize) }
    })
    const fs = getComputedStyle(foot)
    return {
      id: cell.dataset.wallId, state: tile.dataset.rose, cell: box(cell), button: box(button), foot: box(foot), mark: box(mark), markKind: mark.dataset.bloomMark,
      footBg: fs.backgroundColor, footShadow: fs.boxShadow, stripes: shown, stripeZ: getComputedStyle(stripes).zIndex, alphas, words, view,
      read: read ? { ...box(read), size: parseFloat(getComputedStyle(read).fontSize), color: getComputedStyle(read).color } : null,
      name: button.getAttribute('aria-label'),
    }
  })
})
// a tap in the middle of each rose's foot lands on its card's button
const footTaps = page => page.evaluate(() => [...document.querySelectorAll('[data-rose]')].map(tile => {
  const foot = tile.querySelector('[data-rose-foot]')
  const button = tile.querySelector('button')
  foot.scrollIntoView({ block: 'center' })
  const r = foot.getBoundingClientRect()
  const x = Math.min(Math.max(r.left + r.width / 2, 24), window.innerWidth - 24)
  const at = document.elementFromPoint(x, r.top + r.height / 2)
  return !!at && (at === button || button.contains(at))
}))
// a screenshot's pixels (a PNG of 8 bits a channel, RGB or RGBA, not interlaced)
const pixels = png => {
  let at = 8, width = 0, height = 0, type = 0
  const data = []
  while (at < png.length) {
    const len = png.readUInt32BE(at), name = png.toString('latin1', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + len)
    if (name === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); type = body[9] }
    if (name === 'IDAT') data.push(body)
    at += 12 + len
  }
  const n = type === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(data))
  const row = width * n
  const out = Buffer.alloc(row * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)]
    for (let i = 0; i < row; i++) {
      const a = i >= n ? out[y * row + i - n] : 0, b = y ? out[(y - 1) * row + i] : 0, c = y && i >= n ? out[(y - 1) * row + i - n] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const add = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      out[y * row + i] = (raw[y * (row + 1) + 1 + i] + add) & 255
    }
  }
  return { width, height, at: (x, y) => [out[(y * width + x) * n], out[(y * width + x) * n + 1], out[(y * width + x) * n + 2]] }
}
// one second of a quiet tone, as a .wav (8kHz, 16-bit, one channel)
const tone = () => {
  const rate = 8000, n = rate
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin(i * 2 * Math.PI * 330 / rate)), 44 + i * 2)
  return b
}
// a capture opens the way the app opens one (the add sheet's event), over Threads
const openCapture = async (page, detail) => {
  await page.goto('/threads')
  await page.waitForSelector('#root > *')
  await page.waitForTimeout(600)
  // a photo: no file chooser; a link: an address already settled, so its tags are showing
  // a sound: a made-up second of tone from a file, since its tags come once there is a clip
  if (detail.kind === 'photo' || detail.kind === 'sound') await page.evaluate(() => { HTMLInputElement.prototype.click = function () {} })
  if (detail.kind === 'link') await page.evaluate(() => localStorage.setItem('bloom_write_draft', JSON.stringify({ kind: 'link', linkUrl: 'https://roses.example/one', linkSet: true, onToday: true })))
  await page.evaluate(d => window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: d })), detail.kind === 'sound' ? { ...detail, source: 'file' } : detail)
  if (detail.kind === 'sound') await page.setInputFiles('[data-testid="sound-file"]', { name: 'made-up.wav', mimeType: 'audio/wav', buffer: tone() })
  await page.waitForSelector('[data-rose-switch]')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}
// how the "make it a rose" row looks, measured in the page
const switchLook = page => page.locator('[data-rose-switch]').evaluate(el => {
  const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[, /]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2] } }
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
  const s = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  const mark = el.querySelector('[data-bloom-mark]')
  const track = el.querySelector('span[aria-hidden="true"]')
  // the tags: what comes straight after it, with the chips in it
  const tags = el.nextElementSibling
  return {
    left: r.left, right: r.right, height: r.height, bg: s.backgroundColor, shadow: s.boxShadow,
    aboveTags: !!tags && tags.querySelectorAll('button').length >= 2 && r.bottom <= tags.getBoundingClientRect().top + 0.5,
    words: [...el.querySelectorAll('span > span')].filter(w => w.textContent.trim()).map(w => { const ws = getComputedStyle(w); return { size: parseFloat(ws.fontSize), color: ws.color, opacity: Number(ws.opacity), lines: Math.round(w.getBoundingClientRect().height / parseFloat(ws.lineHeight)), contrast: ratio(rgb(ws.color), rgb(s.backgroundColor)) } }),
    mark: { size: mark.getBoundingClientRect().width, stroke: getComputedStyle(mark).stroke },
    track: { width: track.getBoundingClientRect().width }, trackBg: getComputedStyle(track).backgroundColor,
    sideways: document.documentElement.scrollWidth - window.innerWidth,
  }
})
const SIGNAL = 'rgb(255, 59, 20)'
const GROUND = 'rgb(246, 245, 240)'
const INK = 'rgb(12, 12, 16)'

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`roses (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    for (const [label, width, height] of SIZES) {
      for (const wall of Object.keys(WALLS)) {
        test(`on the wall at ${label}, ${wall}: waiting, then read`, async ({ baseURL }) => {
          page = await samplePage(browser, baseURL, { width, height, more: wallOf(wall) })
          await ready(page)
          const ids = WALLS[wall].map(r => r.id)
          const before = await measure(page)
          expect(before.map(t => t.id).sort()).toEqual([...ids].sort())
          for (const t of before) {
            const tag = `${t.id} waiting`
            expect(t.state, tag).toBe('waiting')
            // the foot: 30px, under the card, covering nothing
            expect(Math.round(t.foot.height), tag).toBe(30)
            expect(Math.abs(t.foot.bottom - t.cell.bottom), tag).toBeLessThanOrEqual(1.5)
            expect(Math.abs(t.button.bottom - t.foot.top), tag).toBeLessThanOrEqual(1.5)
            expect(Math.abs(t.button.height + 30 - t.cell.height), tag).toBeLessThanOrEqual(3)
            // solid red, the rose in white, 21px, with 12px beside it, clear of the screen's edge
            expect(t.footBg, tag).toBe(SIGNAL)
            expect(t.markKind, tag).toBe('white')
            expect(Math.round(t.mark.width), tag).toBe(21)
            expect(t.mark.right, tag).toBeLessThanOrEqual(Math.min(t.foot.right, t.view.right) - 11.5)
            expect(t.mark.left, tag).toBeGreaterThanOrEqual(Math.max(t.foot.left, t.view.left) + 8)
            expect(t.read, tag).toBeNull()
            // the card is as it would be: no stripes, its words at full strength
            expect(t.stripes, tag).toBe(0)
            for (const w of t.words) expect(w.opacity, tag).toBe(1)
            expect(t.name, tag).toMatch(/^rose, (words|quote|photo|link|sound|line), not read yet/)
          }
          // a tap on the foot opens the card
          expect(await footTaps(page)).toEqual(ids.map(() => true))
          // read each: open it and close it
          for (const id of ids) {
            await page.locator(`[data-wall-id="${id}"] button`).first().scrollIntoViewIfNeeded()
            await page.locator(`[data-wall-id="${id}"] button`).first().click()
            await expect(page.locator('[data-open-card]')).toHaveCount(1)
            await page.keyboard.press('Escape')
            await expect(page.locator('[data-open-card]')).toHaveCount(0)
            await expect(page.locator(`[data-wall-id="${id}"] [data-rose="read"]`)).toHaveCount(1)
          }
          await page.waitForTimeout(350)
          const after = await measure(page)
          for (const t of after) {
            const tag = `${t.id} read`
            const was = before.find(b => b.id === t.id)
            expect(t.state, tag).toBe('read')
            // the tile does not change size or place
            expect(Math.abs(t.cell.width - was.cell.width), tag).toBeLessThanOrEqual(0.5)
            expect(Math.abs(t.cell.height - was.cell.height), tag).toBeLessThanOrEqual(0.5)
            expect(Math.abs(t.cell.left - was.cell.left), tag).toBeLessThanOrEqual(0.5)
            // the foot empties to the ground with a red outline, the rose in red
            expect(t.footBg, tag).toBe(GROUND)
            expect(t.footShadow, tag).toContain('1.5px')
            expect(t.footShadow.replace(/\s/g, ''), tag).toContain('rgb(255,59,20)')
            expect(t.markKind, tag).toBe('red')
            expect(t.mark.right, tag).toBeLessThanOrEqual(Math.min(t.foot.right, t.view.right) - 11.5)
            // "read" in mono at the left in ink, never under 12px; where there is no room for it, it goes and the rose stays
            expect(t.read, tag).toBeTruthy()
            expect(t.read.size, tag).toBeGreaterThanOrEqual(12)
            expect(t.read.color, tag).toBe(INK)
            const gone = t.read.top >= t.foot.bottom - 1
            if (!gone) {
              expect(t.read.right, tag).toBeLessThanOrEqual(t.mark.left + 0.5)
              expect(t.read.left, tag).toBeGreaterThanOrEqual(Math.max(t.foot.left, t.view.left) + 8)
            }
            if (width === 393 || width === 1440) expect(gone, `${tag}: "read" shows at this width`).toBe(false)
            // stripes over the card, under its words; the words at 4.5:1 or better on either stripe
            expect(t.stripes, tag).toBe(1)
            expect(t.alphas.length, tag).toBe(2)
            for (const w of t.words) {
              expect(Number(w.z), tag).toBeGreaterThan(Number(t.stripeZ))
              expect(w.contrast, `${tag} contrast`).toBeGreaterThanOrEqual(4.5)
              expect(w.opacity, tag).toBeGreaterThanOrEqual(0.88)
            }
            expect(t.name, tag).toMatch(/^rose, (words|quote|photo|link|sound|line), read/)
          }
          // the stripes meant for a dark card are on ink and deep green, the light ones elsewhere
          const darkIds = ['r-green', 'r-ink', 'r-quote', 'r-link', 'r-sound', 'r-link-words', 'r-sound-plain', 'r-green-quote']
          for (const t of after) expect(t.alphas, t.id).toEqual(darkIds.includes(t.id) ? [0.34, 0.1] : [0.78, 0.42])
          // nothing overlaps on the wall
          const overlaps = await page.evaluate(() => {
            const rs = [...document.querySelectorAll('[data-wall-id], [data-edit-square]')].map(el => el.getBoundingClientRect())
            let n = 0
            for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (rs[i].left < rs[j].right - 0.5 && rs[j].left < rs[i].right - 0.5 && rs[i].top < rs[j].bottom - 0.5 && rs[j].top < rs[i].bottom - 0.5) n++
            return n
          })
          expect(overlaps).toBe(0)
        })
      }
    }

    test('nothing fades with reduced motion; otherwise the change takes 200ms', async ({ baseURL }) => {
      const times = p => p.evaluate(() => ['[data-rose-foot]', '[data-rose-stripes]'].map(s => getComputedStyle(document.querySelector(s)).transitionDuration))
      page = await samplePage(browser, baseURL, { more: wallOf('light') })
      await ready(page)
      for (const t of await times(page)) expect(t.split(',').every(x => parseFloat(x) < 0.001)).toBe(true)
      await page.context().close()
      page = await samplePage(browser, baseURL, { reducedMotion: 'no-preference', more: wallOf('light') })
      await ready(page)
      for (const t of await times(page)) expect(t).toContain('0.2s')
    })

    // ── opened: no red foot (that is the wall's) ──
    const openFoot = p => p.evaluate(() => {
      const card = document.querySelector('[data-open-card]')
      const foot = card.querySelector('[data-rose-open-foot]')
      if (!foot) return null
      const r = foot.getBoundingClientRect(), c = card.getBoundingClientRect(), m = foot.querySelector('[data-bloom-mark]').getBoundingClientRect()
      const s = getComputedStyle(foot)
      const labels = [...foot.querySelectorAll('span span')].map(el => ({ text: el.textContent, color: getComputedStyle(el).color, size: parseFloat(getComputedStyle(el).fontSize), left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }))
      const cs = getComputedStyle(card), ms = getComputedStyle(foot.querySelector('[data-bloom-mark]'))
      return {
        left: r.left - c.left, right: c.right - r.right, bottom: c.bottom - r.bottom, toScreen: window.innerHeight - r.bottom, height: r.height, padTop: parseFloat(s.paddingTop), padBottom: parseFloat(s.paddingBottom),
        wordsHeight: foot.firstElementChild.getBoundingClientRect().height, lineAbove: parseFloat(s.borderTopWidth), shadow: s.boxShadow,
        cardBg: cs.backgroundColor, cardColor: cs.color, markStroke: ms.stroke, markFill: ms.fill, markTop: m.top - r.top, markBottom: r.bottom - m.bottom,
        bg: s.backgroundColor, mark: foot.querySelector('[data-bloom-mark]').dataset.bloomMark, markSize: Math.round(m.width), markRight: r.right - m.right, markLeft: m.left, labels,
        head: card.querySelector('[data-card-head]').textContent, note: !!foot.querySelector('[data-read-note]'),
        bar: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0,
      }
    })
    const openRose = async (p, id) => {
      await p.locator(`[data-wall-id="${id}"] button`).first().scrollIntoViewIfNeeded()
      await p.locator(`[data-wall-id="${id}"] button`).first().click()
      await expect(p.locator(`[data-open-card="${id}"]`)).toHaveCount(1)
    }

    for (const [label, width, height] of [['320', 320, 568], ['393', 393, 852]]) {
      for (const [wall, ids] of [['dark', ['r-sage', 'r-ink', 'r-green']], ['light', ['r-plain', 'r-gold']], ['kinds', ['r-photo', 'r-link']]]) {
        test(`opened at ${label}, ${wall}: no red foot. the card's own colour, no line above, the rose a line in the colour of its words`, async ({ baseURL }) => {
          page = await samplePage(browser, baseURL, { width, height, more: wallOf(wall) })
          await ready(page)
          // any other bloom's foot, for its height (one that is not a line: no chips in it)
          const plain = await page.evaluate(() => [...document.querySelectorAll('[data-wall-id]')].find(el => !el.querySelector('[data-rose]') && /^b-(quote|entry)/.test(el.dataset.wallId))?.dataset.wallId)
          await openRose(page, plain)
          expect(await openFoot(page)).toBeNull()
          const usual = await page.evaluate(() => document.querySelector('[data-open-card]').lastElementChild.getBoundingClientRect().height)
          await page.keyboard.press('Escape')
          await expect(page.locator('[data-open-card]')).toHaveCount(0)
          for (const id of ids) {
            await openRose(page, id)
            const f = await openFoot(page)
            const tag = `${id} at ${label}`
            expect(f.head, tag).toMatch(/^rose · ([a-z]+ · )?\d+ of \d+$/)
            // nothing red, no ground of its own, no line above it
            expect(f.bg, tag).toBe('rgba(0, 0, 0, 0)')
            expect(f.lineAbove, tag).toBe(0)
            expect(f.shadow, tag).toBe('none')
            expect(Math.abs(f.left), tag).toBeLessThanOrEqual(0.5)
            expect(Math.abs(f.right), tag).toBeLessThanOrEqual(0.5)
            expect(Math.abs(f.toScreen), tag).toBeLessThanOrEqual(0.5)
            // as it was before the red one: the same padding, and the rose adds no height
            expect(f.bar, tag).toBeGreaterThan(0)
            expect(f.padTop, tag).toBe(10)
            expect(f.padBottom, tag).toBe(18 + f.bar)
            expect(Math.abs(f.height - (f.padTop + f.wordsHeight + f.padBottom)), tag).toBeLessThanOrEqual(0.5)
            // date (and need) at the left and the note under them while unread, in the colour of the card's words
            expect(f.labels.length, tag).toBe(2)
            expect(f.labels[0].text, tag).toMatch(/^[a-z]{3} \d+/)
            expect(f.labels[1].text, tag).toBe('counts as read when you move on or close')
            for (const l of f.labels) { expect(l.color, tag).toBe(f.cardColor); expect(l.size, tag).toBeGreaterThanOrEqual(12); expect(l.right, tag).toBeLessThanOrEqual(f.markLeft - 8) }
            // the drawn rose at the right, 28px: a line in that colour, filled with the card's
            expect(f.mark, tag).toBe('line')
            expect(f.markSize, tag).toBe(28)
            expect(Math.round(f.markRight), tag).toBe(22)
            expect(f.markStroke, tag).toBe(f.cardColor)
            expect(f.markFill, tag).toBe(f.cardBg)
            expect(f.markStroke, tag).not.toBe(SIGNAL)
            expect(f.markFill, tag).not.toBe(SIGNAL)
            // whole, inside the foot and above the safe area
            expect(f.markTop, tag).toBeGreaterThanOrEqual(0)
            expect(f.markBottom, tag).toBeGreaterThanOrEqual(f.bar)
            await page.keyboard.press('Escape')
            await expect(page.locator('[data-open-card]')).toHaveCount(0)
            // read: it opens the same, without the note, and is then as tall as any foot
            await openRose(page, id)
            const again = await openFoot(page)
            expect(again.note, tag).toBe(false)
            expect(again.bg, tag).toBe('rgba(0, 0, 0, 0)')
            expect(again.mark, tag).toBe('line')
            expect(Math.abs(again.height - usual), tag).toBeLessThanOrEqual(0.5)
            expect(again.markTop, tag).toBeGreaterThanOrEqual(0)
            expect(again.markBottom, tag).toBeGreaterThanOrEqual(again.bar)
            await page.keyboard.press('Escape')
            await expect(page.locator('[data-open-card]')).toHaveCount(0)
          }
        })
      }
    }

    test('opened on a desktop: the same foot, in the card’s colour, at the height of the bottom bar; swiping on a phone, the foot moves with its card', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false, more: wallOf('light') })
      await ready(page)
      await openRose(page, 'r-gold')
      const f = await openFoot(page)
      const bar = await page.evaluate(() => document.querySelector('nav[class*="tabBar"]')?.getBoundingClientRect().height || 0)
      expect(f.bg).toBe('rgba(0, 0, 0, 0)')
      expect(f.lineAbove).toBe(0)
      expect(Math.abs(f.left)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(f.right)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(f.bottom)).toBeLessThanOrEqual(0.5)
      expect(bar).toBeGreaterThan(40)
      expect(Math.abs(f.height - bar)).toBeLessThanOrEqual(1.5)
      expect(f.mark).toBe('line')
      expect(f.markSize).toBe(28)
      expect(Math.round(f.markRight)).toBe(40)
      expect(f.markStroke).toBe(f.cardColor)
      expect(f.markFill).toBe(f.cardBg)
      expect(f.markTop).toBeGreaterThanOrEqual(0)
      expect(f.markBottom).toBeGreaterThanOrEqual(0)
      for (const l of f.labels) { expect(l.color).toBe(f.cardColor); expect(l.right).toBeLessThanOrEqual(f.markLeft - 8) }
      await page.context().close()

      // a phone, mid-swipe from the bloom before a rose: the rose's card comes in whole, its foot with it
      page = await samplePage(browser, baseURL, { reducedMotion: 'no-preference', more: wallOf('light') })
      await ready(page)
      const order = await page.evaluate(() => [...document.querySelectorAll('[data-wall-id]')].map(el => { const r = el.getBoundingClientRect(); return { id: el.dataset.wallId, top: Math.round(r.top), left: r.left, rose: !!el.querySelector('[data-rose]') } }).sort((a, b) => a.top - b.top || a.left - b.left))
      const at = order.findIndex((t, i) => i > 0 && t.rose && !order[i - 1].rose)
      expect(at).toBeGreaterThan(0)
      await openRose(page, order[at - 1].id)
      await page.waitForTimeout(300)
      const moved = await page.evaluate(async () => {
        const el = document.querySelector('[data-open-card]')
        // (from its foot line: never a control or a waveform)
        const line = el.lastElementChild.firstElementChild.getBoundingClientRect()
        const y = line.top + line.height / 2, x = 300
        const ev = (type, cx) => new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: cx, clientY: y })
        const under = () => document.elementFromPoint(x, y) || document.body
        under().dispatchEvent(ev('pointerdown', x))
        for (let i = 1; i <= 6; i++) { await new Promise(r => setTimeout(r, 20)); under().dispatchEvent(ev('pointermove', x - 30 * i)) }
        await new Promise(r => setTimeout(r, 60))
        const beside = document.querySelector('[data-open-beside="1"]')
        const foot = beside?.querySelector('[data-rose-open-foot]')
        if (!foot) return { none: true, beside: !!beside, drawn: document.querySelectorAll('[data-open-card], [data-open-beside]').length }
        const b = beside.getBoundingClientRect(), f = foot.getBoundingClientRect()
        return { card: b.left, foot: f.left, width: f.width, cardWidth: b.width, bg: getComputedStyle(foot).backgroundColor, bottom: window.innerHeight - f.bottom }
      })
      expect(moved).not.toHaveProperty('none')
      expect(moved.card).toBeGreaterThan(100) // part of the way in
      expect(moved.card).toBeLessThan(393)
      expect(Math.abs(moved.foot - moved.card)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(moved.width - moved.cardWidth)).toBeLessThanOrEqual(0.5)
      expect(moved.bg).toBe('rgba(0, 0, 0, 0)')
      expect(Math.abs(moved.bottom)).toBeLessThanOrEqual(0.5)
    })

    // The red is the outermost line of the foot, at its sides and under it,
    // on every background, waiting and read: never a rim of the card's own
    // colour (or its hairline) outside it. Read off the screen's own pixels.
    for (const wall of Object.keys(WALLS)) {
      test(`the foot's red is its outermost line, ${wall}: waiting and read`, async ({ baseURL }) => {
        page = await samplePage(browser, baseURL, { scale: 2, more: wallOf(wall) })
        await ready(page)
        const ids = WALLS[wall].map(r => r.id)
        const edges = async state => {
          for (const id of ids) {
            const foot = page.locator(`[data-wall-id="${id}"] [data-rose-foot]`)
            await foot.evaluate(el => el.scrollIntoView({ block: 'center' }))
            await page.waitForTimeout(60)
            const box = await page.locator(`[data-wall-id="${id}"]`).evaluate(el => {
              const t = el.getBoundingClientRect(), f = el.querySelector('[data-rose-foot]').getBoundingClientRect()
              return { left: t.left, right: t.right, bottom: t.bottom, midY: f.top + f.height / 2, midX: f.left + f.width / 2 }
            })
            // a strip from 3px outside the tile to 4px inside it, at each side and under it
            const strips = [
              ['left', { x: box.left - 3, y: Math.floor(box.midY), width: 7, height: 1 }, 'x', 1],
              ['right', { x: box.right - 4, y: Math.floor(box.midY), width: 7, height: 1 }, 'x', -1],
              ['bottom', { x: Math.floor(box.midX), y: box.bottom - 4, width: 1, height: 7 }, 'y', -1],
            ]
            for (const [name, clip, axis, dir] of strips) {
              // (a tile at the screen's edge has nothing outside it there)
              if (clip.x < 0 || clip.x + clip.width > 393) continue
              const img = pixels(await page.screenshot({ clip }))
              const line = axis === 'x' ? Array.from({ length: img.width }, (_, i) => img.at(i, 0)) : Array.from({ length: img.height }, (_, i) => img.at(0, i))
              if (dir < 0) line.reverse()
              // from outside in: the first pixel that is not what is outside the tile
              const out = line[0]
              const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
              const first = line.find(px => far(px, out) > 24)
              expect(first, `${id} ${state} ${name}: something is drawn`).toBeTruthy()
              expect(far(first, [255, 59, 20]), `${id} ${state} ${name}: the first line is the red`).toBeLessThanOrEqual(24)
            }
          }
        }
        await edges('waiting')
        for (const id of ids) { await openRose(page, id); await page.keyboard.press('Escape'); await expect(page.locator('[data-open-card]')).toHaveCount(0) }
        await expect(page.locator('[data-rose="read"]')).toHaveCount(ids.length)
        await page.waitForTimeout(300)
        await edges('read')
      })
    }

    test('in Threads a rose has no foot; the roses’ own page shows the mark beside its name', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { more: wallOf('light') })
      await page.goto('/threads/tag/anchor/roses')
      await page.waitForSelector('[data-wall-id]')
      expect(await page.locator('[data-rose], [data-rose-foot]').count()).toBe(0)
      await expect(page.locator('h1 [data-bloom-mark]')).toHaveCount(1)
      await expect(page.locator('h1')).toHaveText('roses')
      // the older address still lands here
      await page.goto('/threads/tag/anchor/anchors')
      await expect(page.locator('h1')).toHaveText('roses')
      await page.goto('/threads/blooms')
      await page.waitForSelector('[data-wall-id]')
      expect(await page.locator('[data-rose], [data-rose-foot]').count()).toBe(0)
    })

    // 51e: making one. On every capture screen for a bloom the row above the tags.
    for (const [label, width, height] of [['320', 320, 568], ['393', 393, 852]]) {
      for (const kind of ['words', 'photo', 'link', 'sound']) {
        test(`the switch on a ${kind} capture at ${label}: off a hairline box, on red with ink; "on today" set before it`, async ({ baseURL }) => {
          page = await samplePage(browser, baseURL, { width, height })
          await openCapture(page, { kind, onToday: true, needId: null })
          const row = page.locator('[data-rose-switch]')
          await expect(row).toHaveCount(1)
          await expect(row).toHaveAttribute('role', 'switch')
          await expect(row).toHaveAttribute('aria-checked', 'false')
          await expect(row).toHaveAccessibleName(/^make it a rose\s*to read again each day$/)
          await row.scrollIntoViewIfNeeded()
          const today = page.getByRole('button', { name: 'on today', exact: true })
          await expect(today).toHaveAttribute('aria-pressed', 'true')
          const off = await switchLook(page)
          expect(off.height).toBeGreaterThanOrEqual(44)
          expect(off.left).toBeGreaterThanOrEqual(0)
          expect(off.right).toBeLessThanOrEqual(width)
          expect(off.bg).toBe(GROUND)
          expect(off.shadow).not.toBe('none') // the hairline
          expect(off.aboveTags).toBe(true)
          expect(off.track.width).toBe(44)
          for (const w of off.words) { expect(w.size).toBeGreaterThanOrEqual(12); expect(w.color).toBe(INK); expect(w.lines).toBe(1) }
          expect(off.mark).toEqual({ size: 30, stroke: INK })
          expect(off.sideways).toBeLessThanOrEqual(0)

          await row.click()
          await expect(row).toHaveAttribute('aria-checked', 'true')
          // (drawn: even with reduced motion everything has a transition of a hundredth of a millisecond)
          await expect.poll(async () => { const l = await switchLook(page); return l.bg === SIGNAL && l.words.every(w => w.opacity === 1) }).toBe(true)
          const on = await switchLook(page)
          expect(on.bg).toBe(SIGNAL)
          expect(on.mark).toEqual({ size: 30, stroke: INK })
          expect(on.trackBg).toBe(INK)
          for (const w of on.words) { expect(w.color).toBe(INK); expect(w.opacity).toBe(1); expect(w.contrast).toBeGreaterThanOrEqual(4.5) }
          // the row itself did not change size, and nothing under it jumped more than the chip that left
          expect(Math.abs(on.height - off.height)).toBeLessThanOrEqual(0.5)
          // while it is on, "on today" is not shown
          await expect(today).toHaveCount(0)
          // ...its value is kept, and comes back when the switch is off. By the keyboard this time.
          await row.focus()
          await page.keyboard.press('Space')
          await expect(row).toHaveAttribute('aria-checked', 'false')
          await expect(today).toHaveAttribute('aria-pressed', 'true')
          await expect.poll(async () => (await switchLook(page)).bg).toBe(GROUND)
        })
      }
    }

    test('a draft with the switch on comes back on, with "on today" kept under it', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, {})
      await openCapture(page, { kind: 'link', onToday: true, needId: null })
      const row = page.locator('[data-rose-switch]')
      await row.click()
      await expect(row).toHaveAttribute('aria-checked', 'true')
      const kept = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('bloom_write_draft') || 'null'); return d && { anchor: d.anchor, onToday: d.onToday } })
      expect(kept).toEqual({ anchor: true, onToday: true })
      // closed and opened again (a new page load: only what the device kept)
      await page.reload()
      await page.waitForTimeout(600)
      await page.evaluate(d => window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: d })), { kind: 'link', onToday: true, needId: null })
      await expect(row).toHaveAttribute('aria-checked', 'true')
      await expect(page.getByRole('button', { name: 'on today', exact: true })).toHaveCount(0)
      await row.click()
      await expect(page.getByRole('button', { name: 'on today', exact: true })).toHaveAttribute('aria-pressed', 'true')
    })

    test('the same row in a bloom’s editor; a line becomes a rose from the line', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, {})
      await page.goto('/threads/blooms')
      const tile = page.locator('[data-wall-id="b-quote"] button').first()
      await tile.scrollIntoViewIfNeeded()
      await tile.click()
      const card = page.locator('[data-open-card]')
      await card.getByRole('button', { name: 'edit', exact: true }).click()
      const row = card.locator('[data-edit-rose] [data-rose-switch]')
      await expect(row).toHaveAttribute('aria-checked', 'false')
      await row.scrollIntoViewIfNeeded()
      expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44)
      const todays = await card.getByRole('button', { name: 'on today', exact: true }).count()
      await row.click()
      await expect(row).toHaveAttribute('aria-checked', 'true')
      expect(await row.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(SIGNAL)
      await expect(card.getByRole('button', { name: 'on today', exact: true })).toHaveCount(0)
      await row.click()
      await expect(card.getByRole('button', { name: 'on today', exact: true })).toHaveCount(todays)
      await page.context().close()

      // the writing screens have no chip for it: /line, and Today's own field
      page = await samplePage(browser, baseURL, {})
      for (const path of ['/line', '/today']) {
        await page.goto(path)
        await page.waitForSelector('textarea')
        await page.waitForTimeout(400)
        expect(await page.locator('[data-rose-switch]').count(), path).toBe(0)
        expect(await page.getByRole('button', { name: /^(roses|make it a rose|a rose)$/ }).count(), path).toBe(0)
      }
    })
  })
}

/* Nothing seen or heard says "anchor" (51a), on any screen: the phone's
   screens one by one (the same list the phone comparison walks) and the
   desktop's. Two things may: a practice's own name, and the person's own
   words. The sample's one row of such words is swapped for others here, so
   the count has to be nought. Only counts and places are ever reported. */
const heard = page => page.evaluate(() => {
  const found = []
  const say = (where, text) => { const n = (String(text || '').match(/anchor/gi) || []).length; if (n) found.push(`${where} ×${n}`) }
  say('title', document.title)
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue
    say(`text in <${el.tagName.toLowerCase()}>`, n.textContent)
  }
  for (const el of document.querySelectorAll('*')) for (const a of ['aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'title', 'alt', 'placeholder']) if (el.hasAttribute(a)) say(`${a} on <${el.tagName.toLowerCase()}>`, el.getAttribute(a))
  return found
})
const OWN_ROSE = { journal: [jrow('r-own', 6, 9, { kind: 'entry', entry: 'made-up words to read each day.', anchor: true, on_today: true })], drop: ['b-anchor'] }
const PARTS = 6
test.describe('no "anchor" left in anything seen or heard', () => {
  let browser
  test.beforeAll(async () => { browser = await chromium.launch() })
  test.afterAll(async () => { await browser?.close() })
  const scenes = SCENES
  for (let part = 0; part < PARTS; part++) {
    test(`the phone's screens, part ${part + 1} of ${PARTS}`, async ({ baseURL }) => {
      test.setTimeout(240_000)
      let seen = 0
      for (const [name, to] of scenes.filter((_, i) => i % PARTS === part)) {
        const page = await samplePage(browser, baseURL, { more: OWN_ROSE })
        // (the two scenes that open the sample's own rose open this one)
        if (name === 'today-anchor-open') { await page.goto('/today'); const t = page.locator('[data-wall-id="r-own"] button').first(); await t.scrollIntoViewIfNeeded(); await t.click(); await expect(page.locator('[data-open-card]')).toBeVisible() }
        else if (name === 'bloom-open-anchor') { await page.goto('/threads/blooms'); const t = page.locator('[data-wall-id="r-own"] button').first(); await t.scrollIntoViewIfNeeded(); await t.click(); await expect(page.locator('[data-open-card]')).toBeVisible() }
        else await to(page)
        expect(await heard(page), name).toEqual([])
        seen += 1
        await page.context().close()
      }
      expect(seen).toBeGreaterThan(0)
    })
  }
  test('the roses’ own page under each address, an open rose being edited, and the desktop', async ({ baseURL }) => {
    test.setTimeout(240_000)
    let page = await samplePage(browser, baseURL, { more: OWN_ROSE })
    for (const path of ['/threads/tag/anchor/roses', '/threads/tag/anchor/anchors', '/threads?filter=anchors', '/threads?filter=roses']) {
      await page.goto(path)
      await page.waitForSelector('[data-wall-id], [data-entry]')
      expect(await heard(page), path).toEqual([])
    }
    await page.goto('/threads/blooms')
    const t = page.locator('[data-wall-id="r-own"] button').first()
    await t.scrollIntoViewIfNeeded()
    await t.click()
    await page.locator('[data-open-card]').getByRole('button', { name: 'edit', exact: true }).click()
    await expect(page.locator('[data-open-card] [data-rose-switch]')).toHaveAttribute('aria-checked', 'true')
    expect(await heard(page), 'editing').toEqual([])
    await page.context().close()

    for (const [width, height] of [[1000, 800], [1440, 900]]) {
      page = await samplePage(browser, baseURL, { width, height, more: OWN_ROSE })
      for (const path of ['/today', '/threads', '/threads/blooms', '/data', '/practices', '/canvas']) {
        await page.goto(path)
        await page.waitForSelector('#root > *')
        await page.waitForTimeout(700)
        expect(await heard(page), `${width} ${path}`).toEqual([])
      }
      await page.context().close()
    }
  })
})
