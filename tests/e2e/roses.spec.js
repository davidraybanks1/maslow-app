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

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, jrow, PICTURE, UID } from './lib/phoneSample.js'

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

    // ── opened (51d) ──
    const openFoot = p => p.evaluate(() => {
      const card = document.querySelector('[data-open-card]')
      const foot = card.querySelector('[data-rose-open-foot]')
      if (!foot) return null
      const r = foot.getBoundingClientRect(), c = card.getBoundingClientRect(), m = foot.querySelector('[data-bloom-mark]').getBoundingClientRect()
      const s = getComputedStyle(foot)
      const labels = [...foot.querySelectorAll('span span')].map(el => ({ text: el.textContent, color: getComputedStyle(el).color, size: parseFloat(getComputedStyle(el).fontSize), left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right }))
      return {
        left: r.left - c.left, right: c.right - r.right, bottom: c.bottom - r.bottom, toScreen: window.innerHeight - r.bottom, height: r.height, padBottom: parseFloat(s.paddingBottom),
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
      test(`opened at ${label}: the foot is red across the full width, down to the bottom, its words in ink, on a light card and a dark one`, async ({ baseURL }) => {
        page = await samplePage(browser, baseURL, { width, height, more: wallOf('dark') })
        await ready(page)
        for (const id of ['r-sage', 'r-ink', 'r-green']) {
          await openRose(page, id)
          const f = await openFoot(page)
          const tag = `${id} at ${label}`
          expect(f.head, tag).toMatch(/^rose · (words · )?\d+ of \d+$/)
          expect(f.bg, tag).toBe(SIGNAL)
          expect(Math.abs(f.left), tag).toBeLessThanOrEqual(0.5)
          expect(Math.abs(f.right), tag).toBeLessThanOrEqual(0.5)
          expect(Math.abs(f.toScreen), tag).toBeLessThanOrEqual(0.5)
          // the safe area is inside it
          expect(f.bar, tag).toBeGreaterThan(0)
          expect(f.padBottom, tag).toBeGreaterThanOrEqual(f.bar + 10)
          // date (and need) at the left in ink, and the note while unread; never white, never under 12px
          expect(f.labels.length, tag).toBe(2)
          expect(f.labels[0].text, tag).toMatch(/^[a-z]{3} \d+/)
          expect(f.labels[1].text, tag).toBe('counts as read when you move on or close')
          for (const l of f.labels) { expect(l.color, tag).toBe(INK); expect(l.size, tag).toBeGreaterThanOrEqual(12); expect(l.right, tag).toBeLessThanOrEqual(f.markLeft - 8) }
          // the rose in white at the right, 34px
          expect(f.mark, tag).toBe('white')
          expect(f.markSize, tag).toBe(34)
          expect(Math.round(f.markRight), tag).toBe(22)
          await page.keyboard.press('Escape')
          await expect(page.locator('[data-open-card]')).toHaveCount(0)
          // read: it opens the same, without the note
          await openRose(page, id)
          const again = await openFoot(page)
          expect(again.note, tag).toBe(false)
          expect(again.bg, tag).toBe(SIGNAL)
          expect(again.mark, tag).toBe('white')
          expect(Math.abs(again.toScreen), tag).toBeLessThanOrEqual(0.5)
          await page.keyboard.press('Escape')
          await expect(page.locator('[data-open-card]')).toHaveCount(0)
        }
        // a bloom that is not a rose has no red foot
        const plain = await page.evaluate(() => [...document.querySelectorAll('[data-wall-id]')].find(el => !el.querySelector('[data-rose]'))?.dataset.wallId)
        await openRose(page, plain)
        expect(await openFoot(page)).toBeNull()
      })
    }

    test('opened on a desktop: the same foot, at the height of the bottom bar; swiping on a phone, the foot moves with its card', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false, more: wallOf('light') })
      await ready(page)
      await openRose(page, 'r-gold')
      const f = await openFoot(page)
      const bar = await page.evaluate(() => document.querySelector('nav[class*="tabBar"]')?.getBoundingClientRect().height || 0)
      expect(f.bg).toBe(SIGNAL)
      expect(Math.abs(f.left)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(f.right)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(f.bottom)).toBeLessThanOrEqual(0.5)
      expect(bar).toBeGreaterThan(40)
      expect(Math.abs(f.height - bar)).toBeLessThanOrEqual(1.5)
      expect(f.mark).toBe('white')
      expect(f.markSize).toBe(34)
      for (const l of f.labels) expect(l.color).toBe(INK)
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
      expect(moved.bg).toBe(SIGNAL)
      expect(Math.abs(moved.bottom)).toBeLessThanOrEqual(0.5)
    })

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
  })
}
