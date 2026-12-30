/**
 * Phase 50: going through opened blooms.
 *
 * Once a bloom is open, a swipe goes to the next one and back to the one
 * before, without closing it; on a desktop the arrow keys do it. What is gone
 * through is the set the person was looking at, in the order they see it.
 * Moving on from an anchor on Today counts as reading it. The whole visit is
 * one step in the history.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js, and a
 * few made-up rows of this file's own). Nothing typed or shown is ever logged.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, jrow, prow, ago, PICTURE, UID } from './lib/phoneSample.js'
import { go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 120_000, mode: 'parallel' })

// ── made-up rows of this file's own ──
// two more anchors (a quote and a photo), a line tagged on today, and the
// practice an all-read day checks
const ANCHORS = ['b-anchor', 'x-anchor2', 'x-anchor3']
const practice = prow('p-anchor', 'reflection', 'Read notes to self')
const withAnchors = (write = null) => ({
  journal: [
    jrow('x-anchor2', 7, 9, { kind: 'quote', entry: 'a second made-up anchor.', anchor: true }),
    jrow('x-anchor3', 8, 9, { kind: 'photo', entry: '', image_url: PICTURE, image_w: 600, image_h: 400, anchor: true }),
    jrow('x-line', 0, 6, { entry: 'a made-up line that is on today.', on_today: true }),
  ],
  practices: [practice],
  state: s => ({ ...s, practicesDB: [...s.practicesDB, practice] }),
  write,
})
// a wall of many: n more words blooms on today (and, for the longest top
// line, the day's five anchors all photos)
const many = n => ({
  journal: [
    ...Array.from({ length: n }, (_, i) => jrow(`m-${i}`, 10 + (i % 40), 7 + (i % 9), { kind: 'entry', entry: `made-up bloom number ${i}.`, on_today: true, tile_bg: ['pink', 'blue', 'gold'][i % 3] })),
    ...Array.from({ length: 5 }, (_, i) => jrow(`m-anchor-${i}`, 60 + i, 9, { kind: 'photo', entry: '', image_url: PICTURE, image_w: 600, image_h: 400, anchor: true })),
  ],
  drop: ['b-anchor'],
})
// blooms with a tag of their own, for the tag's page
const tagged = {
  journal: [
    jrow('k-quote', 3, 11, { kind: 'quote', entry: 'a made-up quote with a tag.', custom: 'kids' }),
    jrow('k-words', 4, 11, { kind: 'entry', entry: 'made-up words with a tag.', custom: 'kids', tile_bg: 'blue' }),
    jrow('k-photo', 6, 11, { kind: 'photo', entry: '', image_url: PICTURE, image_w: 600, image_h: 400, custom: 'kids' }),
    jrow('k-link', 7, 11, { kind: 'link', entry: '', link_url: 'https://tagged.example/one', link_title: 'a made-up page', custom: 'kids' }),
  ],
}

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`going through opened blooms (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    const open = async (baseURL, path = '/today', { size = [393, 852], more = null, motion = 'reduce' } = {}) => {
      page = await samplePage(browser, baseURL, { width: size[0], height: size[1], insets: size[0] < 900, reducedMotion: motion, more })
      await go(page, path)
      return page
    }
    const desk = (baseURL, path = '/today', opts = {}) => open(baseURL, path, { size: [1440, 900], ...opts })
    const card = p => p.locator('[data-open-card]')
    const shown = p => p.evaluate(() => document.querySelector('[data-open-card]')?.dataset.openCard || null)
    const head = p => p.evaluate(() => document.querySelector('[data-open-card] [data-card-head]')?.textContent || null)
    const drawn = p => p.evaluate(() => document.querySelectorAll('[data-open-card], [data-open-beside]').length)
    const hist = p => p.evaluate(() => ({ len: window.history.length, side: window.history.state?.usr?.side || null, path: location.pathname }))
    // the tiles of a wall or a list, in the order they are on the screen
    const onScreen = (p, attr = 'data-wall-id', within = 'body') => p.evaluate(([a, w]) => {
      const seen = new Set()
      return [...document.querySelector(w).querySelectorAll(`[${a}]`)]
        .map(el => { const r = el.getBoundingClientRect(); return { id: el.getAttribute(a), top: Math.round(r.top), left: r.left } })
        .filter(t => (seen.has(t.id) ? false : seen.add(t.id)))
        .sort((x, y) => x.top - y.top || x.left - y.left)
        .map(t => t.id)
    }, [attr, within])
    const openTile = async (p, id, attr = 'data-wall-id') => {
      const tile = p.locator(`[${attr}="${id}"]`).first()
      await tile.scrollIntoViewIfNeeded()
      await (await tile.evaluate(el => el.matches('button')) ? tile : tile.locator('button').first()).click()
      await expect.poll(() => shown(p)).toBe(id)
      // (and its step is in the history)
      await expect.poll(async () => (await hist(p)).side).toBe(`card:${id}`)
    }
    // where a swipe starts: on the card's foot line (never a control)
    const footAt = p => p.evaluate(() => {
      const el = document.querySelector('[data-open-card]')
      const r = el.lastElementChild.firstElementChild.getBoundingClientRect()
      return { x: Math.min(Math.max(r.left + 180, 60), el.offsetWidth - 40), y: r.top + r.height / 2 }
    })
    /* a finger's swipe, as the events a phone sends (a test's browser has no
       finger): down, a few moves, up. gap: ms between moves. */
    const swipe = async (p, dx, { dy = 0, steps = 5, gap = 6, from = null, up = true } = {}) => {
      const at = from || await footAt(p)
      await p.evaluate(async ([dx, dy, steps, gap, x, y, up]) => {
        const ev = (type, cx, cy) => new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cx, clientY: cy })
        const under = () => document.elementFromPoint(x, y) || document.body
        under().dispatchEvent(ev('pointerdown', x, y))
        for (let i = 1; i <= steps; i++) {
          await new Promise(r => setTimeout(r, gap))
          under().dispatchEvent(ev('pointermove', x + (dx * i) / steps, y + (dy * i) / steps))
        }
        if (up) under().dispatchEvent(ev('pointerup', x + dx, y + dy))
      }, [dx, dy, steps, gap, at.x, at.y, up])
    }
    const letGo = p => p.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: 0, clientY: 0 })))
    const next = async (p, to) => { await swipe(p, -220); await expect.poll(() => shown(p)).toBe(to) }
    const prev = async (p, to) => { await swipe(p, 220); await expect.poll(() => shown(p)).toBe(to) }
    // forward to the end and back to the start, by swipes; the order is the screen's
    const through = async (p, order) => {
      await openTile(p, order[0], order.attr)
      for (let i = 1; i < order.length; i++) {
        await next(p, order[i])
        expect(await head(p)).toContain(`${i + 1} of ${order.length}`)
      }
      // the last: it gives a little and stays
      await swipe(p, -220)
      await p.waitForTimeout(80)
      expect(await shown(p)).toBe(order[order.length - 1])
      for (let i = order.length - 2; i >= 0; i--) await prev(p, order[i])
      await swipe(p, 220)
      await p.waitForTimeout(80)
      expect(await shown(p)).toBe(order[0])
      expect(await head(p)).toContain(`1 of ${order.length}`)
      expect(await card(p).count()).toBe(1)
    }

    // ── the set, and its order ──

    test('today: every kind, the anchors and a tagged line, forward to the end and back', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { more: withAnchors() })
      const order = await onScreen(p)
      expect(order.length).toBe(13)
      for (const id of [...ANCHORS, 'x-line', 'b-sound', 'b-photo', 'b-link', 'b-quote', 'b-entry']) expect(order).toContain(id)
      await through(p, order)
      // the kinds named in the top line
      const kinds = new Set()
      for (let i = 0; i < order.length; i++) {
        kinds.add((await head(p)).replace(/ · \d+ of \d+$/, ''))
        if (i < order.length - 1) await next(p, order[i + 1])
      }
      for (const k of ['words', 'quote', 'photo', 'link', 'sound', 'line', 'rose · words', 'rose · quote', 'rose · photo']) expect([...kinds]).toContain(k)
    })

    test('threads: the three, when one of the three was opened', async ({ baseURL }) => {
      const p = await open(baseURL, '/threads')
      const three = await onScreen(p, 'data-bloom-tile')
      expect(three.length).toBe(3)
      three.attr = 'data-bloom-tile'
      await through(p, three)
    })

    test('threads, by day: the blooms of that list, across its days; a written entry opens alone', async ({ baseURL }) => {
      const p = await open(baseURL, '/threads')
      await p.locator('[data-part="day"] > button').first().click()
      await expect(p.locator('[data-by-day]')).toBeVisible()
      const blooms = await onScreen(p, 'data-small-bloom', '[data-by-day]')
      expect(blooms.length).toBeGreaterThan(3)
      await openTile(p, blooms[0], 'data-small-bloom')
      expect(await head(p)).toContain('1 of ')
      await next(p, blooms[1])
      await prev(p, blooms[0])
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await expect(card(p)).toHaveCount(0)
      // an entry: no count, no buttons, and a swipe goes nowhere
      const entry = p.locator('[data-by-day] [data-entry]').first()
      const id = await entry.getAttribute('data-entry')
      await entry.scrollIntoViewIfNeeded()
      await entry.locator('button').first().click()
      await expect.poll(() => shown(p)).toBe(id)
      expect(await head(p)).not.toMatch(/ of /)
      await expect(card(p).locator('[data-step]')).toHaveCount(0)
      await swipe(p, -220)
      await p.waitForTimeout(80)
      expect(await shown(p)).toBe(id)
    })

    test('threads, search: the blooms found', async ({ baseURL }) => {
      const p = await open(baseURL, '/threads')
      await p.getByLabel('find a word').fill('the')
      await expect(p.locator('[data-find-results]')).toBeVisible()
      const found = await p.evaluate(() => [...new Set([...document.querySelectorAll('[data-find-results] [data-found] [data-found-bloom]')].map(el => el.getAttribute('data-found-bloom')))])
      expect(found.length).toBeGreaterThan(1)
      await openTile(p, found[0], 'data-found-bloom')
      expect(await head(p)).toContain(`1 of ${found.length}`)
      await next(p, found[1])
    })

    test('all blooms: the newest wall, in reading order', async ({ baseURL }) => {
      const reads = []
      const p = await open(baseURL, '/threads/blooms', { more: { write: ({ table, method, body }) => { if (table === 'journal' && method === 'PATCH' && body.includes('anchor_read_at')) reads.push(1); return null } } })
      const order = await onScreen(p)
      expect(order.length).toBe(10)
      await through(p, order)
      // an anchor is among them, and was opened and gone past: here that
      // does not count as reading it
      expect(order).toContain('b-anchor')
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await p.waitForTimeout(300)
      expect(reads.length).toBe(0)
      await expect(p.locator('[data-read-note]')).toHaveCount(0)
    })

    test('a tag’s page: its blooms, in reading order; its entries open alone', async ({ baseURL }) => {
      const p = await open(baseURL, '/threads/tag/tag/kids', { more: tagged })
      await expect(p.locator('[data-wall-id]').first()).toBeVisible()
      const order = await onScreen(p)
      expect([...order].sort()).toEqual(['k-link', 'k-photo', 'k-quote', 'k-words'])
      await through(p, order)
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await p.locator('[data-entry="o-3"] button').first().click()
      await expect.poll(() => shown(p)).toBe('o-3')
      expect(await head(p)).not.toMatch(/ of /)
    })

    test('a need’s page and a day on data: the same', async ({ baseURL }) => {
      const p = await open(baseURL, '/mandala/reflection', { more: { journal: [jrow('n-1', 3, 12, { kind: 'entry', entry: 'made-up words for a need.', need_id: 'reflection' }), jrow('n-2', 4, 12, { kind: 'quote', entry: 'a made-up quote for a need.', need_id: 'reflection' })] } })
      const first = p.getByRole('button', { name: /made-up words for a need/ }).first()
      await first.scrollIntoViewIfNeeded()
      await first.click()
      await expect.poll(() => shown(p)).toBe('n-1')
      expect(await head(p)).toBe('words · 1 of 3')
      await next(p, 'n-2')
      await next(p, 'b-quote2')
      await prev(p, 'n-2')
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await expect(card(p)).toHaveCount(0)
      await expect.poll(async () => (await hist(p)).side).toBeNull()
      // a day on data
      await go(p, '/data')
      await p.locator('[data-view="calendar"]').first().click()
      await p.locator(`[data-calendar] [data-day="${ago(5)}"]`).first().click()
      await expect(p.locator('[data-day-page]')).toBeVisible()
      await expect(p.locator('[data-day-page] [data-small-bloom]').first()).toBeVisible()
      const blooms = await onScreen(p, 'data-small-bloom', '[data-day-page]')
      expect(blooms.length).toBe(2)
      await openTile(p, blooms[0], 'data-small-bloom')
      expect(await head(p)).toContain('1 of 2')
      await next(p, blooms[1])
      await prev(p, blooms[0])
    })

    // ── the swipe ──

    test('a short drag settles back, a flick goes, and at most three cards are drawn', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { motion: 'no-preference' })
      const order = await onScreen(p)
      await openTile(p, order[3])
      await p.waitForTimeout(250)
      // held part-way: this one and its two neighbours, whole, in their own places
      await swipe(p, -70, { gap: 40, up: false })
      expect(await drawn(p)).toBe(3)
      const beside = await p.evaluate(() => [...document.querySelectorAll('[data-open-beside]')].map(el => ({ at: el.getAttribute('data-open-beside'), inert: el.hasAttribute('inert'), left: Math.round(el.getBoundingClientRect().left), w: el.offsetWidth, dialog: el.getAttribute('role') })))
      expect(beside.map(b => b.at).sort()).toEqual(['-1', '1'])
      for (const b of beside) { expect(b.inert).toBe(true); expect(b.dialog).toBeNull() }
      const mine = await p.evaluate(() => Math.round(document.querySelector('[data-open-card]').getBoundingClientRect().left))
      expect(mine).toBe(-70)
      expect(beside.find(b => b.at === '1').left).toBe(-70 + beside[0].w)
      expect(beside.find(b => b.at === '-1').left).toBe(-70 - beside[0].w)
      // let go short of a quarter of the width: it settles back
      await letGo(p)
      await expect.poll(() => drawn(p)).toBe(1)
      expect(await shown(p)).toBe(order[3])
      expect(await p.evaluate(() => document.querySelector('[data-open-card]').style.transform)).toBe('')
      // a quick flick, shorter than a quarter: it goes
      await swipe(p, -60, { steps: 3, gap: 5 })
      await expect.poll(() => shown(p)).toBe(order[4])
      await expect.poll(() => drawn(p)).toBe(1)
      // right: the one before
      await swipe(p, 150, { steps: 4, gap: 10 })
      await expect.poll(() => shown(p)).toBe(order[3])
      // the card is still open after all of it, and a tap closes it
      const at = await footAt(p)
      await p.mouse.click(at.x, at.y)
      await expect(card(p)).toHaveCount(0)
    })

    test('a drag that turns into a scroll, a drag down on the top line, a drag from the waveform', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { motion: 'no-preference' })
      const order = await onScreen(p)
      await openTile(p, 'b-entry')
      // down first, then sideways: it is the words' scroll, never a swipe
      await swipe(p, -200, { dy: 260, steps: 8 })
      await p.waitForTimeout(300)
      expect(await shown(p)).toBe('b-entry')
      // sideways on the top line is a swipe; the pull lets go
      const top = await p.evaluate(() => { const r = document.querySelector('[data-open-card] [data-card-head]').getBoundingClientRect(); return { x: r.left + 150, y: r.top + r.height / 2 } })
      const after = order[order.indexOf('b-entry') + 1]
      await swipe(p, -220, { dy: 12, from: top })
      await expect.poll(() => shown(p)).toBe(after)
      // a drag down on the top line pulls the card to close, as before
      const t2 = await p.evaluate(() => { const r = document.querySelector('[data-open-card] [data-card-head]').getBoundingClientRect(); return { x: r.left + 150, y: r.top + r.height / 2 } })
      await p.mouse.move(t2.x, t2.y)
      await p.mouse.down()
      await p.mouse.move(t2.x + 4, t2.y + 140, { steps: 6 })
      await p.mouse.up()
      await expect(card(p)).toHaveCount(0)
      // a drag on a sound's waveform moves through the sound, not to the next
      await openTile(p, 'b-sound')
      const wave = await p.evaluate(() => { const r = document.querySelector('[data-open-card] [role="slider"]').getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + r.height / 2 } })
      await p.mouse.move(wave.x, wave.y)
      await p.mouse.down()
      await p.mouse.move(wave.x - 180, wave.y, { steps: 6 })
      await p.mouse.up()
      await p.waitForTimeout(300)
      expect(await shown(p)).toBe('b-sound')
      // nor does it start in the first 20px at the left edge (Safari's own back)
      const y = (await footAt(p)).y
      await swipe(p, 220, { from: { x: 8, y } })
      await p.waitForTimeout(300)
      expect(await shown(p)).toBe('b-sound')
    })

    test('ten fast swipes land on the tenth, and never skip one', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { more: many(30), motion: 'no-preference' })
      const order = await onScreen(p)
      await openTile(p, order[0])
      const seen = await p.evaluate(async () => {
        const out = []
        const mo = new MutationObserver(() => { const id = document.querySelector('[data-open-card]')?.dataset.openCard; if (id && out[out.length - 1] !== id) out.push(id) })
        mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-open-card'] })
        window.__seen = out
        return out.length
      })
      expect(seen).toBe(0)
      for (let i = 0; i < 10; i++) await swipe(p, -230, { steps: 3, gap: 3 })
      await expect.poll(() => shown(p)).toBe(order[10])
      // each one on the way was shown, in order
      expect((await p.evaluate(() => window.__seen)).filter(id => id !== order[0])).toEqual(order.slice(1, 11))
      await expect.poll(() => drawn(p)).toBe(1)
    })

    test('reduced motion: nothing slides, the next one is simply there', async ({ baseURL }) => {
      const p = await open(baseURL, '/today')
      const order = await onScreen(p)
      await openTile(p, order[2])
      await swipe(p, -200, { up: false })
      expect(await drawn(p)).toBe(1)
      expect(await p.evaluate(() => document.querySelector('[data-open-card]').style.transform)).toBe('')
      await letGo(p)
      await expect.poll(() => shown(p)).toBe(order[3])
      expect(await drawn(p)).toBe(1)
    })

    test('a set of one has no count and no swipe; a set of 200 stays quick', async ({ baseURL }) => {
      let p = await open(baseURL, '/threads/tag/need/reflection')
      await expect(p.locator('[data-wall-id]').first()).toBeVisible()
      expect((await onScreen(p)).length).toBe(1)
      await openTile(p, 'b-quote2')
      expect(await head(p)).toBe('quote')
      await expect(card(p).locator('[data-step]')).toHaveCount(0)
      await swipe(p, -220)
      await p.waitForTimeout(80)
      expect(await shown(p)).toBe('b-quote2')
      await p.context().close()

      p = await open(baseURL, '/today', { more: many(190), motion: 'no-preference' })
      const order = await onScreen(p)
      expect(order.length).toBeGreaterThanOrEqual(200)
      await openTile(p, order[0])
      expect(await head(p)).toContain(`1 of ${order.length}`)
      // a move is drawn in well under a frame or two each, with never more
      // than three cards on the page
      const took = await p.evaluate(async n => {
        const btn = () => document.querySelector('[data-open-card] [data-step="next"]')
        let most = 0
        const t0 = performance.now()
        for (let i = 0; i < n; i++) {
          btn().click()
          await new Promise(r => requestAnimationFrame(r))
          most = Math.max(most, document.querySelectorAll('[data-open-card], [data-open-beside]').length)
        }
        return { ms: (performance.now() - t0) / n, most }
      }, 60)
      expect(took.most).toBe(1)
      expect(took.ms).toBeLessThan(60)
      expect(await shown(p)).toBe(order[60])
      for (let i = 0; i < 5; i++) await swipe(p, -230, { steps: 3, gap: 3 })
      await expect.poll(() => shown(p)).toBe(order[65])
    })

    test('320 wide: the longest top line fits beside "close ✕"', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { size: [320, 568], more: many(135) })
      const order = await onScreen(p)
      expect(order.length).toBeGreaterThanOrEqual(140)
      // the last photo that is an anchor, past the hundredth
      const at = order.map((id, i) => [id, i]).filter(([id, i]) => id.startsWith('m-anchor-') && i >= 99).pop()
      expect(at).toBeTruthy()
      await openTile(p, at[0])
      const line = await p.evaluate(() => {
        const c = document.querySelector('[data-open-card]')
        const h = c.querySelector('[data-card-head]')
        const x = [...c.querySelectorAll('button')].find(b => b.textContent.includes('close'))
        return { text: h.textContent, right: h.getBoundingClientRect().right, close: x.getBoundingClientRect().left, fits: h.scrollWidth <= h.clientWidth + 1, size: parseFloat(getComputedStyle(h).fontSize) }
      })
      expect(line.text).toMatch(new RegExp(`^rose · (photo · )?${at[1] + 1} of ${order.length}$`))
      expect(line.fits).toBe(true)
      expect(line.right).toBeLessThanOrEqual(line.close - 8)
      expect(line.size).toBeGreaterThanOrEqual(12)
    })

    // ── where you are, and the two buttons ──

    test('the two buttons: hidden on a phone until a keyboard reaches them; a move is said once', async ({ baseURL }) => {
      const p = await open(baseURL, '/today')
      const order = await onScreen(p)
      await openTile(p, order[1])
      const nextBtn = card(p).getByRole('button', { name: 'next bloom' })
      const prevBtn = card(p).getByRole('button', { name: 'previous bloom' })
      await expect(nextBtn).toHaveCount(1)
      await expect(prevBtn).toHaveCount(1)
      expect((await nextBtn.boundingBox()).width).toBeLessThanOrEqual(1)
      // (Safari tabs to a button with ⌥ held)
      const tab = engineName === 'webkit' ? 'Alt+Tab' : 'Tab'
      await p.keyboard.press(tab)
      await expect(prevBtn).toBeFocused()
      expect((await prevBtn.boundingBox()).width).toBeGreaterThanOrEqual(44)
      await p.keyboard.press(tab)
      await expect(nextBtn).toBeFocused()
      await p.keyboard.press('Enter')
      await expect.poll(() => shown(p)).toBe(order[2])
      // the focus is on "next bloom" again, on the new card
      await expect(card(p).getByRole('button', { name: 'next bloom' })).toBeFocused()
      const said = p.locator('[data-open-said]')
      await expect(said).toHaveAttribute('aria-live', 'polite')
      await expect(said).toHaveText(new RegExp(`^[a-z, ]+, 3 of ${order.length}(, .+)?$`))
      await expect(said).toHaveCount(1)
      // at the first one "previous bloom" is off
      await p.keyboard.press(`Shift+${tab}`)
      await p.keyboard.press('Enter')
      await p.keyboard.press('Enter')
      await expect.poll(() => shown(p)).toBe(order[0])
      await expect(card(p).getByRole('button', { name: 'previous bloom' })).toBeDisabled()
      await expect(card(p).getByRole('button', { name: 'next bloom' })).toBeFocused()
    })

    test('a sound that is moved to does not start itself; each one starts at its own top; closing leaves the screen at the last one', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { more: many(30) })
      const order = await onScreen(p)
      const i = order.indexOf('b-sound')
      if (i > 0) { await openTile(p, order[i - 1]); await next(p, 'b-sound') } else { await openTile(p, order[1]); await prev(p, 'b-sound') }
      await expect(card(p).getByRole('button', { name: 'play', exact: true })).toBeVisible()
      await expect(card(p).getByRole('button', { name: 'pause', exact: true })).toHaveCount(0)
      // on through the wall to one far down it
      const far = order[order.length - 2]
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await expect(card(p)).toHaveCount(0)
      await openTile(p, order[0])
      await p.evaluate(n => { for (let k = 0; k < n; k++) document.querySelector('[data-open-card] [data-step="next"]').click() }, order.length - 2)
      await expect.poll(() => shown(p)).toBe(far)
      expect(await p.evaluate(() => document.querySelector('[data-open-card] [data-card-body]').scrollTop)).toBe(0)
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await expect(card(p)).toHaveCount(0)
      // its tile is in view, and has the focus
      const tile = p.locator(`[data-wall-id="${far}"]`)
      await expect(tile).toBeInViewport()
      await expect(tile.locator('button').first()).toBeFocused()
    })

    // ── anchors ──

    const watch = () => {
      const seen = { reads: {}, fail: false }
      const write = ({ table, method, search, body }) => {
        if (table === 'journal' && method === 'PATCH' && body.includes('anchor_read_at')) {
          const id = /id=eq\.([^&]+)/.exec(search)?.[1]
          seen.reads[id] = (seen.reads[id] || 0) + 1
          if (seen.fail) return { status: 500, body: { message: 'made-up failure', code: 'XX000' } }
          return { status: 200, body: [{ id }] }
        }
        return null
      }
      return { seen, write }
    }
    // how many times the practice an all-read day checks is checked today
    // (the app's own saved state; with no account here nothing is sent)
    const checks = p => p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('maslow_state') || '{}')
      return Object.values(s.checkins || {}).flat().filter(c => c.practice_id === 'p-anchor' || c.practice_text === 'Read notes to self').length
    })
    const mark = (p, id) => p.evaluate(i => document.querySelector(`[data-wall-id="${i}"] [data-rose]`)?.getAttribute('data-rose') || null, id)

    test('an anchor: swiped past is read once and written once; peeked is not; going back writes nothing', async ({ baseURL }) => {
      const { seen, write } = watch()
      const p = await open(baseURL, '/today', { more: withAnchors(write), motion: 'no-preference' })
      const order = await onScreen(p)
      const a = order.find(id => ANCHORS.includes(id))
      const i = order.indexOf(a)
      expect(i).toBeGreaterThan(0)
      expect(i).toBeLessThan(order.length - 1)
      // the one before it: the anchor comes in beside it, and settles back
      await openTile(p, order[i - 1])
      await swipe(p, -70, { gap: 40, up: false })
      expect(await p.evaluate(() => document.querySelector('[data-open-beside="1"]')?.textContent.includes('rose'))).toBe(true)
      await letGo(p)
      await expect.poll(() => drawn(p)).toBe(1)
      await p.waitForTimeout(150)
      expect(seen.reads[a] || 0).toBe(0)
      expect(await mark(p, a)).toBe('waiting')
      // onto it: still not read (it is read when it is left)
      await next(p, a)
      await expect(card(p)).toHaveAttribute('data-anchor-open', a)
      await expect(card(p).locator('[data-read-note]')).toHaveText('counts as read when you move on or close')
      await p.waitForTimeout(150)
      expect(seen.reads[a] || 0).toBe(0)
      // past it: read, written once
      await next(p, order[i + 1])
      await expect.poll(() => seen.reads[a] || 0).toBe(1)
      await expect.poll(() => mark(p, a)).toBe('read')
      // back to it and on again: nothing more is written, and the note is gone
      await prev(p, a)
      await expect(card(p).locator('[data-read-note]')).toHaveCount(0)
      await next(p, order[i + 1])
      await prev(p, a)
      await card(p).getByRole('button', { name: 'close ✕' }).click()
      await p.waitForTimeout(250)
      expect(seen.reads[a]).toBe(1)
      expect(await checks(p)).toBe(0)
    })

    test('the last anchor read, in the middle of swiping, checks the practice once; nothing covers the card', async ({ baseURL }) => {
      const { seen, write } = watch()
      const p = await open(baseURL, '/today', { more: withAnchors(write) })
      const order = await onScreen(p)
      await openTile(p, order[0])
      for (let i = 1; i < order.length; i++) await next(p, order[i])
      // (the last of the wall is still the one shown: every anchor before it is read)
      const lastAnchor = ANCHORS.includes(order[order.length - 1])
      if (lastAnchor) await prev(p, order[order.length - 2])
      await expect.poll(() => checks(p)).toBe(1)
      for (const a of ANCHORS) expect(seen.reads[a]).toBe(1)
      // the card is still open and still swipes; whatever was said is not over its words
      await expect(card(p)).toHaveCount(1)
      const covered = await p.evaluate(() => {
        const body = document.querySelector('[data-open-card] [data-card-body]').getBoundingClientRect()
        return [...document.querySelectorAll('[role="status"], [role="alert"]')].filter(el => !el.closest('[data-open-card]') && el.textContent.trim()).some(el => {
          const r = el.getBoundingClientRect()
          const over = r.width > 1 && r.height > 1 && r.bottom > body.top && r.top < body.bottom
          return over && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[role="status"], [role="alert"]') === el
        })
      })
      expect(covered).toBe(false)
      const here = await shown(p)
      await prev(p, order[order.indexOf(here) - 1])
      await next(p, here)
      await p.waitForTimeout(200)
      expect(await checks(p)).toBe(1)
    })

    test('a write that fails puts the anchor back; with no signal, swiping past does what closing does', async ({ baseURL }) => {
      const { seen, write } = watch()
      seen.fail = true
      let p = await open(baseURL, '/today', { more: withAnchors(write) })
      let order = await onScreen(p)
      const a = order.find(id => ANCHORS.includes(id) && order.indexOf(id) < order.length - 1)
      await openTile(p, a)
      await next(p, order[order.indexOf(a) + 1])
      await expect.poll(() => seen.reads[a] || 0).toBe(1)
      await expect.poll(() => mark(p, a)).toBe('waiting')
      // (said under the card, which stays open and still swipes)
      await expect(card(p)).toHaveCount(1)
      await prev(p, a)
      await expect(card(p).locator('[data-read-note]')).toHaveCount(1)
      await p.context().close()

      // no signal: closed, then (a fresh page) swiped past: the same either way
      const after = async how => {
        const w = watch()
        const q = await open(baseURL, '/today', { more: withAnchors(w.write) })
        order = await onScreen(q)
        const id = order.find(x => ANCHORS.includes(x) && order.indexOf(x) < order.length - 1)
        await openTile(q, id)
        await q.context().setOffline(true)
        if (how === 'close') await card(q).getByRole('button', { name: 'close ✕' }).click()
        else { await next(q, order[order.indexOf(id) + 1]); await card(q).getByRole('button', { name: 'close ✕' }).click() }
        await expect(card(q)).toHaveCount(0)
        await q.waitForTimeout(600)
        const out = { mark: await mark(q, id), said: await q.evaluate(() => [...document.querySelectorAll('[role="status"]')].map(el => el.textContent.trim()).filter(Boolean).length), reads: w.seen.reads[id] || 0 }
        await q.context().setOffline(false)
        await q.context().close()
        return out
      }
      const closed = await after('close')
      page = null
      const swiped = await after('swipe')
      expect(swiped).toEqual(closed)
    })

    // ── history ──

    for (const size of [[393, 852], [1440, 900]]) {
      test(`history at ${size[0]}: anchor to bloom to anchor to line, then back once`, async ({ baseURL }) => {
        const wide = size[0] >= 900
        const p = await open(baseURL, '/threads', { size, more: withAnchors() })
        // (somewhere to go back to, then today)
        await p.locator(wide ? '[data-frame] a[href="/today"], [data-frame] [data-nav="today"]' : 'a[href="/today"], [data-nav="today"]').first().click()
        await expect(p.locator('[data-wall-id]').first()).toBeVisible()
        await settle(p)
        const before = await hist(p)
        expect(before.path).toBe('/today')
        const order = await onScreen(p, 'data-wall-id', wide ? '[data-frame]' : 'body')
        const move = async to => {
          const from = order.indexOf(await (wide ? p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent.match(/data-(?:wall-id|line-id|entry)="([^"]+)"/)?.[1]) : shown(p)))
          const steps = order.indexOf(to) - from
          for (let k = 0; k < Math.abs(steps); k++) {
            if (wide) await p.keyboard.press(steps > 0 ? 'ArrowRight' : 'ArrowLeft')
            else await swipe(p, steps > 0 ? -220 : 220)
            await p.waitForTimeout(30)
          }
        }
        const isOpen = async id => {
          if (wide) await expect.poll(() => p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent || '')).toContain(`="${id}"`)
          else await expect.poll(() => shown(p)).toBe(id)
        }
        const blooms = order.filter(id => !ANCHORS.includes(id) && id !== 'x-line')
        const [a1, a2] = order.filter(id => ANCHORS.includes(id))
        await p.locator(`${wide ? '[data-frame] ' : ''}[data-wall-id="${a1}"] button`).first().click()
        await isOpen(a1)
        await expect.poll(async () => (await hist(p)).len).toBe(before.len + 1)
        await move(blooms[2]); await isOpen(blooms[2])
        await move(a2); await isOpen(a2)
        await move('x-line'); await isOpen('x-line')
        if (wide) await expect(p.locator('[data-page] [data-page-pane]')).toBeVisible()
        // one step for the whole visit
        const now = await hist(p)
        expect(now.len).toBe(before.len + 1)
        expect(now.path).toBe('/today')
        // back, once: it closes, and this is still today
        await p.goBack()
        await expect(p.locator('[data-open-card]')).toHaveCount(0)
        await expect(p.locator('[data-page-pane]')).toHaveCount(0)
        await expect.poll(async () => (await hist(p)).side).toBeNull()
        expect((await hist(p)).path).toBe('/today')
        await expect(p.locator(`${wide ? '[data-frame] ' : ''}[data-wall-id="${a1}"]`)).toBeVisible()
        // then the screen's own back: to where today was come to from
        await p.goBack()
        await expect.poll(async () => (await hist(p)).path).toBe('/threads')
        // and nothing was opened again on the way
        await expect(p.locator('[data-open-card]')).toHaveCount(0)
      })
    }

    test('loaded again with an anchor open: it is open again, and back still closes it', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { more: withAnchors() })
      const order = await onScreen(p)
      const a = order.find(id => ANCHORS.includes(id))
      await openTile(p, a)
      await next(p, order[order.indexOf(a) + 1])
      await prev(p, a)
      const len = (await hist(p)).len
      await p.reload()
      await expect.poll(() => shown(p)).toBe(a)
      // (the set is the whole wall, once the wall has filled again)
      await expect.poll(() => head(p)).toContain(` of ${order.length}`)
      expect((await hist(p)).len).toBe(len)
      await p.goBack()
      await expect(card(p)).toHaveCount(0)
      expect((await hist(p)).path).toBe('/today')
    })

    test('a desktop: leaving today from the sidebar with a rose open counts it as read, once; a reload does not', async ({ baseURL }) => {
      const { seen, write } = watch()
      const p = await desk(baseURL, '/today', { more: withAnchors(write) })
      const order = await onScreen(p)
      const a = order.find(id => ANCHORS.includes(id))
      await openTile(p, a)
      await expect(card(p)).toHaveAttribute('data-anchor-open', a)
      // loaded again: it is open again, and has not been counted
      await p.reload()
      await expect.poll(() => shown(p)).toBe(a)
      await p.waitForTimeout(300)
      expect(seen.reads[a] || 0).toBe(0)
      await expect(card(p).locator('[data-read-note]')).toHaveCount(1)
      // another screen from the sidebar: that is leaving it
      await p.locator('[data-frame] a[href="/threads"], [data-frame] [data-nav="threads"]').first().click()
      await expect(card(p)).toHaveCount(0)
      await expect.poll(() => seen.reads[a] || 0).toBe(1)
      expect((await hist(p)).path).toBe('/threads')
      // and on today again its tile is read; nothing more was written
      await p.locator('[data-frame] a[href="/today"], [data-frame] [data-nav="today"]').first().click()
      await expect.poll(() => mark(p, a)).toBe('read')
      await p.waitForTimeout(250)
      expect(seen.reads[a]).toBe(1)
      // one that is not a rose, left the same way: nothing is written at all
      const plain = order.find(id => !ANCHORS.includes(id) && id !== 'x-line')
      await openTile(p, plain)
      await p.locator('[data-frame] a[href="/threads"], [data-frame] [data-nav="threads"]').first().click()
      await expect(card(p)).toHaveCount(0)
      await p.waitForTimeout(250)
      expect(Object.values(seen.reads).reduce((n, v) => n + v, 0)).toBe(1)
    })

    test('a swipe does not start with words selected; with the selection gone it does', async ({ baseURL }) => {
      const p = await open(baseURL, '/today')
      const order = await onScreen(p)
      const i = order.indexOf('b-anchor')
      expect(i).toBeGreaterThan(0)
      expect(i).toBeLessThan(order.length - 1)
      await openTile(p, 'b-anchor')
      // the card's own words, selected (as a long press would)
      const picked = await p.evaluate(() => {
        const el = document.querySelector('[data-open-card]')
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let best = null
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (!n.parentElement.closest('button') && (!best || n.textContent.length > best.textContent.length)) best = n
        const r = document.createRange()
        r.selectNodeContents(best)
        const sel = window.getSelection()
        sel.removeAllRanges()
        sel.addRange(r)
        return !sel.isCollapsed
      })
      expect(picked).toBe(true)
      for (const dx of [-220, 220]) {
        await swipe(p, dx, { gap: 30, up: false })
        // nothing came in beside it and it did not move
        expect(await drawn(p)).toBe(1)
        expect(await p.evaluate(() => document.querySelector('[data-open-card]').style.transform)).toBe('')
        await letGo(p)
        await p.waitForTimeout(120)
        expect(await shown(p)).toBe('b-anchor')
        expect(await p.evaluate(() => !window.getSelection().isCollapsed)).toBe(true)
      }
      await p.evaluate(() => window.getSelection().removeAllRanges())
      await next(p, order[i + 1])
    })

    test('a phone: a swipe does not start while the editor is open; closed again, it does', async ({ baseURL }) => {
      // (all blooms: "edit" is always on the card there)
      const p = await open(baseURL, '/threads/blooms', { motion: 'no-preference' })
      await expect(p.locator('[data-wall-id]').first()).toBeVisible()
      const order = await onScreen(p)
      const id = 'b-entry'
      const i = order.indexOf(id)
      expect(i).toBeGreaterThanOrEqual(0)
      await openTile(p, id)
      await card(p).getByRole('button', { name: 'edit', exact: true }).click()
      await expect(card(p)).toHaveAttribute('data-editing', '')
      await expect(card(p).getByRole('textbox').first()).toBeVisible()
      // from the top line, from the words' field and from the middle of the card
      const places = await p.evaluate(() => {
        const c = document.querySelector('[data-open-card]')
        const mid = el => { const r = el.getBoundingClientRect(); return { x: Math.min(Math.max(r.left + r.width / 2, 60), 330), y: r.top + r.height / 2 } }
        return [mid(c.querySelector('[data-card-head]')), mid(c.querySelector('textarea, input')), { x: 200, y: Math.min(c.getBoundingClientRect().bottom - 30, window.innerHeight - 30) }]
      })
      for (const from of places) for (const dx of [-220, 220]) {
        await swipe(p, dx, { gap: 30, up: false, from })
        expect(await drawn(p)).toBe(1)
        expect(await p.evaluate(() => document.querySelector('[data-open-card]').style.transform)).toBe('')
        await letGo(p)
        await p.waitForTimeout(100)
        expect(await shown(p)).toBe(id)
        await expect(card(p)).toHaveAttribute('data-editing', '')
      }
      // the editor closed: the same finger goes on
      await card(p).getByRole('button', { name: 'cancel', exact: true }).click()
      await expect(card(p)).not.toHaveAttribute('data-editing', '')
      if (i < order.length - 1) await next(p, order[i + 1])
      else await prev(p, order[i - 1])
    })

    test('crossing 900px with one open: it stays open, and it is still one step', async ({ baseURL }) => {
      const p = await open(baseURL, '/today', { size: [800, 900] })
      const order = await onScreen(p)
      const before = (await hist(p)).len
      await openTile(p, order[2])
      await next(p, order[3])
      await p.setViewportSize({ width: 1300, height: 900 })
      await expect(p.locator('[data-page] [data-open-card]')).toHaveAttribute('data-open-card', order[3])
      await p.locator('[data-page] [data-open-card]').locator('[data-card-head]').click()
      await p.keyboard.press('ArrowRight')
      await expect(p.locator('[data-page] [data-open-card]')).toHaveAttribute('data-open-card', order[4])
      expect((await hist(p)).len).toBe(before + 1)
      await p.setViewportSize({ width: 800, height: 900 })
      await expect(p.locator('[data-page]')).toHaveCount(0)
      await expect.poll(() => shown(p)).toBe(order[4])
      await prev(p, order[3])
      expect((await hist(p)).len).toBe(before + 1)
      await p.goBack()
      await expect(card(p)).toHaveCount(0)
      expect((await hist(p)).path).toBe('/today')
    })

    // ── taken off, deleted ──

    test('taken off today in the middle: it stays with its chip off, and is out of the set once moved on from', async ({ baseURL }) => {
      const p = await open(baseURL, '/today')
      const order = await onScreen(p)
      const i = order.indexOf('b-quote')
      await p.locator('[data-edit-square]').click()
      await openTile(p, 'b-quote')
      const chip = card(p).getByRole('button', { name: /today$/ })
      await chip.click()
      await expect(card(p).getByRole('button', { name: 'put on today' })).toHaveAttribute('aria-pressed', 'false')
      // still here, and it can be put back
      expect(await shown(p)).toBe('b-quote')
      expect(await head(p)).toContain(`${i + 1} of ${order.length}`)
      await card(p).getByRole('button', { name: 'put on today' }).click()
      await expect(card(p).getByRole('button', { name: 'take off today' })).toHaveAttribute('aria-pressed', 'true')
      await card(p).getByRole('button', { name: 'take off today' }).click()
      await expect(card(p).getByRole('button', { name: 'put on today' })).toBeVisible()
      // moved on: the set is one shorter, and going back passes over it
      const after = order.filter(id => id !== 'b-quote')
      const to = i < order.length - 1 ? order[i + 1] : order[i - 1]
      if (i < order.length - 1) await next(p, to); else await prev(p, to)
      expect(await head(p)).toContain(`${after.indexOf(to) + 1} of ${after.length}`)
      if (i > 0 && i < order.length - 1) await prev(p, order[i - 1])
    })

    test('deleted in the middle: the next one shows; the last: the one before; the only one: it closes', async ({ baseURL }) => {
      const gone = (p, id) => p.evaluate(i => window.dispatchEvent(new CustomEvent('maslow:entry-deleted', { detail: { id: i } })), id)
      let p = await open(baseURL, '/today')
      const order = await onScreen(p)
      await openTile(p, order[4])
      await gone(p, order[4])
      await expect.poll(() => shown(p)).toBe(order[5])
      expect(await head(p)).toContain(`5 of ${order.length - 1}`)
      // on to the last, and that one deleted: the one before it
      const rest = order.filter(id => id !== order[4])
      for (let k = 5; k < rest.length; k++) await next(p, rest[k])
      await gone(p, rest[rest.length - 1])
      await expect.poll(() => shown(p)).toBe(rest[rest.length - 2])
      expect(await head(p)).toContain(`${rest.length - 1} of ${rest.length - 1}`)
      await expect(card(p)).toHaveCount(1)
      await p.context().close()
      // the only one
      p = await open(baseURL, '/threads/tag/need/reflection')
      await expect(p.locator('[data-wall-id]').first()).toBeVisible()
      const before = (await hist(p)).len
      await openTile(p, 'b-quote2')
      await gone(p, 'b-quote2')
      await expect(card(p)).toHaveCount(0)
      await expect.poll(async () => (await hist(p)).side).toBeNull()
      expect((await hist(p)).len).toBe(before + 1)
    })

    // ── a desktop ──

    test('a desktop: the arrows and the two buttons; the tile is marked and kept in view', async ({ baseURL }) => {
      const p = await desk(baseURL, '/today', { more: many(40) })
      const side = p.locator('[data-page] [data-open-card]')
      const order = await onScreen(p, 'data-wall-id', '[data-frame]')
      await p.locator(`[data-frame] [data-wall-id="${order[0]}"] button`).first().click()
      await expect(side).toHaveAttribute('data-open-card', order[0])
      // the two buttons, before "back to your page ✕", in the card's colour
      const b = await side.evaluate(el => {
        const prev = el.querySelector('[data-step="prev"]').getBoundingClientRect()
        const next = el.querySelector('[data-step="next"]').getBoundingClientRect()
        const back = [...el.querySelectorAll('button')].find(x => x.textContent.includes('back to your page')).getBoundingClientRect()
        return { order: prev.left < next.left && next.right <= back.left, shown: prev.width >= 24 && next.width >= 24, colour: getComputedStyle(el.querySelector('[data-step="next"]')).color === getComputedStyle(el).color, off: el.querySelector('[data-step="prev"]').disabled, faint: getComputedStyle(el.querySelector('[data-step="prev"]')).opacity }
      })
      expect(b).toEqual({ order: true, shown: true, colour: true, off: true, faint: '0.3' })
      await side.locator('[data-step="next"]').click()
      await expect(side).toHaveAttribute('data-open-card', order[1])
      // the arrows, with the focus on the card
      await p.keyboard.press('ArrowRight')
      await expect(side).toHaveAttribute('data-open-card', order[2])
      await p.keyboard.press('ArrowLeft')
      await expect(side).toHaveAttribute('data-open-card', order[1])
      // with a modifier held they are the browser's
      for (const k of ['Shift+ArrowRight', 'Alt+ArrowRight', 'Control+ArrowRight', 'Meta+ArrowRight']) await p.keyboard.press(k)
      await p.waitForTimeout(100)
      // (⌘→ and ⌥→ may be the browser's own history keys: only this is asked)
      expect((await hist(p)).path).toBe('/today')
      await expect(side).toHaveAttribute('data-open-card', order[1])
      // ten fast presses land on the tenth
      for (let k = 0; k < 10; k++) await p.keyboard.press('ArrowRight', { delay: 0 })
      await expect(side).toHaveAttribute('data-open-card', order[11])
      // there is no slide: one card, no neighbours
      expect(await drawn(p)).toBe(1)
      // a key held down never moves faster than the cards are drawn
      await p.keyboard.down('ArrowRight')
      const moved = await p.evaluate(async () => {
        const ids = new Set()
        const t0 = performance.now()
        let frames = 0
        while (performance.now() - t0 < 300) {
          for (let k = 0; k < 20; k++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }))
          await new Promise(r => requestAnimationFrame(r))
          frames += 1
          ids.add(document.querySelector('[data-open-card]')?.dataset.openCard)
        }
        return { ids: ids.size, frames }
      })
      await p.keyboard.up('ArrowRight')
      expect(moved.ids).toBeLessThanOrEqual(moved.frames)
      // far down the wall: its tile is marked, and in view in the sidebar
      const far = order[order.length - 3]
      const at = await side.getAttribute('data-open-card')
      for (let k = order.indexOf(at); k < order.indexOf(far); k++) await p.keyboard.press('ArrowRight')
      await expect(side).toHaveAttribute('data-open-card', far)
      await expect.poll(() => p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent || '')).toContain(`[data-wall-id="${far}"]`)
      await expect(p.locator(`[data-frame] [data-wall-id="${far}"]`)).toBeInViewport()
      // ↑ and ↓ do not move between cards
      await p.keyboard.press('ArrowDown')
      await p.keyboard.press('ArrowUp')
      await expect(side).toHaveAttribute('data-open-card', far)
    })

    test('a desktop: where the arrows work and where they are left alone; the page is as it was', async ({ baseURL }) => {
      const p = await desk(baseURL, '/today', { more: withAnchors() })
      const main = p.locator('#desk-page-field')
      const side = p.locator('[data-page] [data-open-card]')
      const marked = () => p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent.match(/data-(?:wall-id|line-id|entry)="([^"]+)"/)?.[1] || null)
      // half a page, the cursor in the middle of it
      await main.click()
      await main.pressSequentially('half a page of made-up words')
      await p.evaluate(() => document.querySelector('#desk-page-field').setSelectionRange(6, 6))
      const order = await onScreen(p, 'data-wall-id', '[data-frame]')
      const blooms = order.filter(id => id !== 'x-line')
      const start = order.indexOf('b-sound') > 0 ? order[order.indexOf('b-sound') - 1] : order[1]
      await p.locator(`[data-frame] [data-wall-id="${start}"] button`).first().click()
      await expect.poll(marked).toBe(start)
      const at = () => marked().then(id => order.indexOf(id))
      // in the sidebar: they work, and the focus stays where it is
      const inSidebar = p.locator(`[data-frame] [data-wall-id="${order[0]}"] button`).first()
      await inSidebar.focus()
      let i = await at()
      await p.keyboard.press('ArrowRight')
      await expect.poll(at).toBe(i + 1)
      await p.keyboard.press('ArrowLeft')
      await expect.poll(at).toBe(i)
      await expect(inSidebar).toBeFocused()
      // on the waveform: they are the sound's
      const go = async id => {
        for (let k = 0; k < order.length && (await marked()) !== id; k++) {
          const d = order.indexOf(id) - (await at())
          await p.keyboard.press(d > 0 ? 'ArrowRight' : 'ArrowLeft')
          await p.waitForTimeout(30)
        }
        await expect.poll(marked).toBe(id)
      }
      await inSidebar.focus()
      await go('b-sound')
      await side.locator('[role="slider"]').focus()
      await p.keyboard.press('ArrowRight')
      await p.keyboard.press('ArrowLeft')
      await p.waitForTimeout(100)
      expect(await marked()).toBe('b-sound')
      // the editor open: nothing moves
      await inSidebar.focus()
      await p.locator('[data-frame] [data-edit-square]').click()
      const editable = blooms.find(id => id.startsWith('b-') && !ANCHORS.includes(id) && id !== 'b-sound')
      await inSidebar.focus()
      await go(editable)
      await side.getByRole('button', { name: 'edit', exact: true }).click()
      await expect(side).toHaveAttribute('data-editing', '')
      await inSidebar.focus()
      await p.keyboard.press('ArrowRight')
      await p.waitForTimeout(100)
      expect(await marked()).toBe(editable)
      // (and not with the focus in the editor either)
      await side.locator('textarea, input').first().focus()
      await p.keyboard.press('ArrowRight')
      await p.waitForTimeout(100)
      expect(await marked()).toBe(editable)
      await p.keyboard.press('Escape')
      await expect(side).not.toHaveAttribute('data-editing', '')
      // a tagged line, reached with an arrow: the entry with "add to this"
      // under it, and its field does not take the cursor
      await inSidebar.focus()
      await go('x-line')
      const pane = p.locator('[data-page] [data-page-pane]')
      await expect(pane).toBeVisible()
      await expect(pane).toHaveAttribute('data-pane-row', 'x-line')
      const field = p.locator('[data-page] #page-pane-field')
      await expect(field).not.toBeFocused()
      await expect(pane.locator('[data-pane-label]')).toContainText(`${order.indexOf('x-line') + 1} of ${order.length}`)
      await expect(pane.locator('[data-step]')).toHaveCount(2)
      // so the arrows keep working: away and back
      const beside = order[order.indexOf('x-line') + (order.indexOf('x-line') > 0 ? -1 : 1)]
      await go(beside)
      await go('x-line')
      await expect(field).not.toBeFocused()
      // a click in the field starts writing; from then on the arrows are the text's
      await field.click()
      await field.pressSequentially('made-up words under it')
      await p.keyboard.press('ArrowLeft')
      await p.keyboard.press('ArrowLeft')
      await p.keyboard.press('ArrowRight')
      await p.waitForTimeout(100)
      expect(await marked()).toBe('x-line')
      await expect(field).toHaveValue('made-up words under it')
      // its unfinished words are kept: away with the button, and back
      await pane.locator(`[data-step="${order.indexOf('x-line') > 0 ? 'prev' : 'next'}"]`).click()
      await expect.poll(marked).toBe(beside)
      await inSidebar.focus()
      await go('x-line')
      await expect(field).toHaveValue('made-up words under it')
      // the page's own field: the arrows are its own
      await pane.locator('[data-pane-back]').click()
      await expect(pane).toHaveCount(0)
      await p.locator(`[data-frame] [data-wall-id="${blooms[1]}"] button`).first().click()
      await expect.poll(marked).toBe(blooms[1])
      await p.keyboard.press('Escape')
      await expect(side).toHaveCount(0)
      // the page's draft and its cursor are as they were
      await expect(main).toHaveValue('half a page of made-up words')
      await expect(main).toBeFocused()
      expect(await p.evaluate(() => { const el = document.querySelector('#desk-page-field'); return [el.selectionStart, el.selectionEnd] })).toEqual([6, 6])
      const draft = await p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `bloom.lineDraft.${UID}`)
      expect(draft.text).toBe('half a page of made-up words')
      // with the cursor in the page's field and nothing open, an arrow is only the cursor's
      await p.keyboard.press('ArrowRight')
      expect(await p.evaluate(() => document.querySelector('#desk-page-field').selectionStart)).toBe(7)
      await expect(side).toHaveCount(0)
    })
  })
}
