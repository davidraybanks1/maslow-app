/**
 * Phase 49b: your page, the right side of a desktop.
 *
 * A white page that is always there: a top line level with the sidebar's,
 * one column for the words, a foot level with the bottom bar. It is the
 * phone's writer: the same draft, tags and day. Focus (⌘. or the word)
 * takes everything else away; Escape or ⌘. brings it back.
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js): every
 * word typed here is made up.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID, NOW } from './lib/phoneSample.js'
import { go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const SIZES = [[900, 700], [1100, 800], [1440, 900], [1920, 1200]]
const DRAFT = `bloom.lineDraft.${UID}`
const field = page => page.locator('#desk-page-field')
const draft = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), DRAFT)
const lines = page => page.evaluate(() => {
  const box = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
  const q = s => document.querySelector(s)
  const paper = q('#desk-page-field')
  const cs = paper && getComputedStyle(paper)
  return {
    sideTop: box(q('[data-frame] [class*="phoneTop"]')),
    bar: box(q('[data-add-plus]')?.closest('nav')),
    top: box(q('[data-page-top]')),
    foot: box(q('[data-page-foot]')),
    page: box(q('[data-page]')),
    words: box(paper),
    type: cs && { size: cs.fontSize, line: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize), track: cs.letterSpacing, family: cs.fontFamily },
    sideways: document.documentElement.scrollWidth - window.innerWidth,
    pageSideways: q('[data-page-scroll]').scrollWidth - q('[data-page-scroll]').clientWidth,
  }
})

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`your page (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })
    const open = async (baseURL, size = [1440, 900], path = '/today') => {
      page = await samplePage(browser, baseURL, { width: size[0], height: size[1], insets: false })
      await go(page, path)
      return page
    }

    for (const [width, height] of SIZES) {
      test(`${width}x${height}: the top lines and the foot lines meet, and the words are centred`, async ({ baseURL }) => {
        await open(baseURL, [width, height])
        const l = await lines(page)
        // the top line ends where the sidebar's top bar ends; the foot
        // starts where the bottom bar starts, and both reach the bottom
        expect(l.top.top).toBe(0)
        expect(Math.abs(l.top.bottom - l.sideTop.bottom)).toBeLessThanOrEqual(0.5)
        expect(Math.abs(l.foot.top - l.bar.top)).toBeLessThanOrEqual(0.5)
        expect(Math.abs(l.foot.bottom - height)).toBeLessThanOrEqual(0.5)
        // one column, centred in the white, 660px at most, 40px or more each side
        const leftGap = l.words.left - l.page.left
        const rightGap = l.page.right - l.words.right
        expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(1)
        expect(l.words.width).toBeLessThanOrEqual(660)
        expect(leftGap).toBeGreaterThanOrEqual(40)
        expect(l.type.size).toBe('22px')
        expect(Math.abs(l.type.line - 1.5)).toBeLessThan(0.01)
        expect(parseFloat(l.type.track)).toBeCloseTo(-0.33, 1)
        expect(l.type.family).toMatch(/Schibsted Grotesk/)
        expect(l.sideways).toBeLessThanOrEqual(0)
        expect(l.pageSideways).toBeLessThanOrEqual(0)
      })
    }

    test('it is ready to type when the app opens, and says only "start anywhere."', async ({ baseURL }) => {
      await open(baseURL)
      await expect(field(page)).toBeFocused()
      await expect(field(page)).toHaveValue('')
      await expect(page.locator('[data-page]').getByText('start anywhere.')).toBeVisible()
      await expect(page.locator('[data-page-count]')).toHaveText('kept as you type')
      const add = page.locator('[data-page-foot]').getByRole('button', { name: /^add( to your day)? ⌘↵$/ })
      await expect(add).toBeDisabled()
      await expect(add).toHaveText(/^add ⌘↵$/)
      // the date, the time and how this part of the day feels, from the check-in
      await expect(page.locator('[data-page-stamp]')).toHaveText(/^tuesday, december 29 · \d{1,2}:14[ap]m · calm$/)
      // the phone's tags, in the phone's order
      const chips = page.locator('[data-page-foot] [role="group"] > button')
      // (51e: nothing here makes a line a rose)
      await expect(chips).toHaveText(['on today', '+ need', '+ your tag'])
      expect(await page.locator('[data-page-foot]').getByText(/rose/).count()).toBe(0)
      // nothing under 12px
      const small = await page.evaluate(() => [...document.querySelectorAll('[data-page] *')].filter(el => el.childNodes.length && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12).length)
      expect(small).toBe(0)
    })

    test('Today’s own write section is not in the sidebar; your day is. On a phone it is as it was', async ({ baseURL }) => {
      await open(baseURL)
      expect(await page.locator('[data-today-write]').count()).toBe(0)
      await expect(page.locator('[data-frame] #your-day')).toHaveCount(1)
      await page.setViewportSize({ width: 800, height: 900 })
      await expect(page.locator('[data-today-write]')).toHaveCount(1)
      await expect(page.locator('#desk-page-field')).toHaveCount(0)
    })

    test('words are counted, kept as they are typed, and still there after the sidebar moves and after a reload', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('the kettle went on before the light did')
      await expect(page.locator('[data-page-count]')).toHaveText('8 words')
      await expect(page.locator('[data-page-foot]').getByRole('button', { name: /^add to your day/ })).toBeEnabled()
      expect((await draft(page)).text).toBe('the kettle went on before the light did')
      // round the sidebar: threads, data, a need, back
      for (const word of ['threads', 'data', 'today']) {
        await page.locator('[data-frame] nav').getByRole('link', { name: word }).click()
        await settle(page)
        await expect(field(page)).toHaveValue('the kettle went on before the light did')
      }
      await page.reload()
      await settle(page)
      await expect(field(page)).toHaveValue('the kettle went on before the light did')
      await expect(field(page)).toBeFocused()
    })

    test('⌘↵ adds it to your day at once; the page empties and the cursor stays', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('soup, and the window open')
      await page.locator('[data-page-foot]').getByRole('button', { name: 'on today' }).click()
      await field(page).focus()
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(field(page)).toHaveValue('')
      await expect(field(page)).toBeFocused()
      await expect(page.locator('[data-frame] #your-day')).toContainText('soup, and the window open')
      await expect(page.locator('[data-page-count]')).toHaveText('kept as you type')
      // the tags start again with the page
      await expect(page.locator('[data-page-foot]').getByRole('button', { name: 'on today' })).toHaveAttribute('aria-pressed', 'false')
      expect(await draft(page)).toBeNull()
      // and the button does the same
      await field(page).pressSequentially('a second one')
      await page.locator('[data-page-foot]').getByRole('button', { name: /^add to your day/ }).click()
      await expect(page.locator('[data-frame] #your-day')).toContainText('a second one')
      await expect(field(page)).toHaveValue('')
    })

    test('with no signal it still goes into your day, and the sidebar says what is waiting', async ({ baseURL }) => {
      await open(baseURL)
      await page.route(/supabase\.co\/rest/, r => (r.request().method() === 'GET' ? r.fallback() : r.abort('internetdisconnected')))
      await field(page).pressSequentially('written with the wifi off')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(field(page)).toHaveValue('')
      await expect(page.locator('[data-frame] #your-day')).toContainText('written with the wifi off')
      // the quiet bar is the sidebar's, and nothing is drawn over the page
      // (it waits three seconds before it says anything: the clock here is
      // fixed, so it is moved on, and the bar is asked to look again)
      await page.clock.setFixedTime(new Date(NOW.getTime() + 6000))
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await expect(page.locator('[data-frame] [data-signal-bar]')).toBeVisible()
      expect(await page.locator('[data-page] [data-signal-bar]').count()).toBe(0)
    })

    test('a chosen tag comes first; a need and your own tag open over the foot', async ({ baseURL }) => {
      await open(baseURL)
      const foot = page.locator('[data-page-foot]')
      const chips = foot.locator('[role="group"][aria-label="tags (optional)"] > button')
      await expect(chips.first()).toHaveText('on today')
      await foot.getByRole('button', { name: 'add a need' }).click()
      await foot.getByRole('group', { name: 'your needs' }).getByRole('button', { name: 'rest' }).click()
      await expect(chips).toHaveText(['rest', 'on today', '+ your tag'])
      await foot.getByRole('button', { name: 'add your tag' }).click()
      await foot.getByRole('group', { name: 'your tags' }).getByRole('button', { name: 'walking' }).click()
      await expect(chips).toHaveText(['rest', 'walking', 'on today'])
      // Escape closes what is open over the foot, and nothing else
      await foot.getByRole('button', { name: /^need: rest/ }).click()
      await expect(foot.getByRole('group', { name: 'your needs' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(foot.getByRole('group', { name: 'your needs' })).toHaveCount(0)
      await expect(page.locator('[data-frame]')).toBeVisible()
      // the tags are kept with the words
      await field(page).pressSequentially('tagged')
      expect(await draft(page)).toMatchObject({ text: 'tagged', anchor: false, needId: 'rest', custom: 'walking', onToday: false })
    })

    test('focus: the word or ⌘. turns it on, Escape or ⌘. turns it off, and Escape never turns it on', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('one paragraph here.')
      await page.keyboard.press('Enter')
      await field(page).pressSequentially('and the one the cursor is in')
      const on = () => page.evaluate(() => document.querySelector('[data-desk-page]').hasAttribute('data-focus'))
      // Escape first: nothing
      await page.keyboard.press('Escape')
      expect(await on()).toBe(false)
      await page.keyboard.press('ControlOrMeta+.')
      expect(await on()).toBe(true)
      // the sidebar, the top line and the foot have left; the words are wider and larger
      await expect(page.locator('[data-frame]')).toBeHidden()
      await expect(page.locator('[data-page-top]')).toBeHidden()
      await expect(page.locator('[data-page-foot]')).toBeHidden()
      await expect(page.getByRole('button', { name: 'leave focus' })).toHaveText('esc')
      // (WebKit draws the wider column a frame after focus turns on: wait for it)
      await expect.poll(async () => (await lines(page)).words.width).toBe(700)
      const l = await lines(page)
      expect(l.page.left).toBe(0)
      expect(l.words.width).toBe(700)
      expect(l.type.size).toBe('25px')
      expect(Math.abs((l.words.left - l.page.left) - (l.page.right - l.words.right))).toBeLessThanOrEqual(1)
      // every paragraph but the cursor's is at 28%
      const ink = await page.evaluate(() => [...document.querySelectorAll('[data-desk-page] [aria-hidden="true"] > span')].map(s => getComputedStyle(s).color))
      expect(ink).toEqual(['rgba(12, 12, 16, 0.28)', 'rgb(12, 12, 16)'])
      await expect(field(page)).toBeFocused()
      // Escape brings it all back, and a second Escape does not take it away again
      await page.keyboard.press('Escape')
      expect(await on()).toBe(false)
      await expect(page.locator('[data-frame]')).toBeVisible()
      await expect(page.locator('[data-page-top]')).toBeVisible()
      await page.keyboard.press('Escape')
      expect(await on()).toBe(false)
      // the word turns it on; "esc" and ⌘. turn it off
      await page.locator('[data-page-top]').getByRole('button', { name: /^focus/ }).click()
      expect(await on()).toBe(true)
      await page.getByRole('button', { name: 'leave focus' }).click()
      expect(await on()).toBe(false)
      await page.keyboard.press('ControlOrMeta+.')
      await page.keyboard.press('ControlOrMeta+.')
      expect(await on()).toBe(false)
      await expect(field(page)).toHaveValue('one paragraph here.\nand the one the cursor is in')
    })

    test('in focus ⌘↵ still adds, and the sidebar has it when it comes back', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('added from inside focus')
      await page.keyboard.press('ControlOrMeta+.')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(field(page)).toHaveValue('')
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-frame] #your-day')).toContainText('added from inside focus')
    })

    test('while typing the top line and the foot fade; the pointer brings them back', async ({ baseURL }) => {
      await open(baseURL)
      await page.mouse.move(900, 400)
      const faded = () => page.evaluate(() => [getComputedStyle(document.querySelector('[data-page-top]')).opacity, getComputedStyle(document.querySelector('[data-page-foot]')).opacity].map(Number))
      expect(await faded()).toEqual([1, 1])
      await field(page).pressSequentially('typing now')
      for (const o of await faded()) expect(o).toBeLessThan(0.5)
      await page.mouse.move(920, 420)
      await expect.poll(faded).toEqual([1, 1])
    })

    // (phase 49b2) "nothing scrolls sideways" was not enough: the last chip
    // lay under the word count. This compares the boxes.
    for (const width of [900, 960, 1000, 1100, 1440]) {
      test(`${width}px: nothing in the foot or the top line lies over anything else`, async ({ baseURL }) => {
        const TAG24 = 'a tag of twenty-four chr'
        expect(TAG24).toHaveLength(24)
        await open(baseURL, [width, 800])
        const boxes = () => page.evaluate(() => {
          const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
          const foot = document.querySelector('[data-page-foot]')
          const tags = foot.querySelector('[role="group"][aria-label="tags (optional)"]')
          const room = foot.querySelector('[data-page-room]')
          const count = foot.querySelector('[data-page-count]')
          const add = foot.querySelector('[data-page-add]')
          const alert = foot.querySelector('[role="alert"]')
          const top = document.querySelector('[data-page-top]')
          const stamp = top.querySelector('[data-page-stamp]')
          const word = top.querySelector('button')
          const pad = parseFloat(getComputedStyle(foot).paddingRight)
          const r = box(room)
          const c = box(count)
          return {
            foot: box(foot), tags: box(tags), add: box(add), pad,
            // the count is drawn whole (inside its room) or not at all
            count: c.top < r.bottom - 1 ? c : null,
            countCut: c.top < r.bottom - 1 && (c.left < r.left - 0.5 || c.right > r.right + 0.5),
            // (51e: with what a draft that is a rose already says, first in the row)
            chips: [...tags.querySelectorAll(':scope > button, :scope > [data-note]')].map(b => ({ ...box(b), text: b.textContent, label: b.getAttribute('aria-label') })),
            tagsScroll: tags.scrollWidth - tags.clientWidth,
            addCut: add.scrollWidth - add.clientWidth,
            alert: alert ? box(alert) : null,
            stamp: box(stamp), word: box(word), topBox: box(top),
            sideways: document.documentElement.scrollWidth - window.innerWidth,
          }
        })
        const apart = (a, b) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5
        let addWidths = {}
        const check = async (name, { wantCount = null, addKind } = {}) => {
          const b = await boxes()
          const row = [['tags', b.tags], ['count', b.count], ['add', b.add]].filter(x => x[1])
          for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length; j++) expect(apart(row[i][1], row[j][1]), `${name}: ${row[i][0]} and ${row[j][0]}`).toBe(true)
          // in order, left to right
          for (let i = 1; i < row.length; i++) expect(row[i][1].left, `${name}: order`).toBeGreaterThanOrEqual(row[i - 1][1].right - 0.5)
          expect(b.countCut, `${name}: the count is whole or gone`).toBe(false)
          // each chip is whole, apart from the others, and stays in its row
          for (let i = 1; i < b.chips.length; i++) expect(b.chips[i].left, `${name}: chips`).toBeGreaterThanOrEqual(b.chips[i - 1].right)
          for (const c of b.chips) expect(c.height, `${name}: a chip is one line`).toBeLessThan(40)
          // the button: all of it, on one line, at the right edge, always the same size
          expect(b.addCut, `${name}: button`).toBeLessThanOrEqual(0)
          expect(b.add.height).toBeLessThan(45)
          expect(Math.abs(b.add.right - (b.foot.right - b.pad)), `${name}: button place`).toBeLessThanOrEqual(0.5)
          if (addKind) { addWidths[addKind] ??= b.add.width; expect(Math.abs(b.add.width - addWidths[addKind]), `${name}: button size`).toBeLessThanOrEqual(0.5) }
          // the tags give way only when the count has already gone
          if (b.tagsScroll > 0) expect(b.count, `${name}: the count goes first`).toBeNull()
          if (wantCount != null) expect(!!b.count, `${name}: count`).toBe(wantCount)
          if (b.alert) {
            expect(b.alert.bottom).toBeLessThanOrEqual(b.foot.top)
            expect(b.alert.left).toBeGreaterThanOrEqual(b.foot.left)
            expect(b.alert.right).toBeLessThanOrEqual(b.foot.right)
          }
          // the top line
          expect(apart(b.stamp, b.word), `${name}: top line`).toBe(true)
          expect(b.word.right).toBeLessThanOrEqual(b.topBox.right)
          expect(b.stamp.left).toBeGreaterThanOrEqual(b.topBox.left)
          expect(b.sideways).toBeLessThanOrEqual(0)
          return b
        }
        const withDraft = async d => {
          await page.evaluate(([k, v]) => { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k) }, [DRAFT, d && { ...d, at: NOW.toISOString() }])
          await page.reload()
          await expect(field(page)).toHaveValue(d?.text || '')
          await settle(page)
        }

        // no tags, nothing written
        let b = await check('empty', { addKind: 'off' })
        if (width >= 1100) expect(b.count).not.toBeNull()
        // words, no tags
        await withDraft({ text: 'some made-up words for the page' })
        b = await check('words', { addKind: 'on' })
        if (width >= 1100) expect(b.count).not.toBeNull()
        // all four chosen
        await withDraft({ text: 'some made-up words for the page', onToday: true, anchor: true, needId: 'rest', custom: 'walking' })
        b = await check('all four', { addKind: 'on' })
        // (51e) the draft is a rose already: it keeps that and says so; no chip turns it on here
        expect(b.chips.map(c => c.text)).toEqual(['a rose', 'on today', 'rest', 'walking'])
        expect(await page.locator('[data-page-foot] [data-note="anchor"]').evaluate(el => ({ tag: el.tagName, size: parseFloat(getComputedStyle(el).fontSize) }))).toEqual({ tag: 'SPAN', size: expect.any(Number) })
        expect(await page.locator('[data-page-foot] [data-note="anchor"]').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12)
        if (width >= 1440) { expect(b.count).not.toBeNull(); expect(b.tagsScroll).toBeLessThanOrEqual(0) }
        // a tag of 24 characters: cut in the foot, whole in its label
        await withDraft({ text: 'some made-up words for the page', onToday: true, anchor: true, needId: 'rest', custom: TAG24 })
        b = await check('long tag', { addKind: 'on' })
        const long = b.chips[3]
        expect(long.text.endsWith('…')).toBe(true)
        expect([...long.text].length).toBeLessThanOrEqual(16)
        expect(long.label).toBe(`your tag: ${TAG24}, change it`)
        if (width <= 900) expect(b.count).toBeNull()
        // the last chip can still be reached: the row scrolls inside itself
        await page.locator('[data-page-foot]').getByRole('button', { name: `your tag: ${TAG24}, change it` }).scrollIntoViewIfNeeded()
        b = await check('long tag, scrolled', { addKind: 'on' })
        expect(b.chips[3].right).toBeLessThanOrEqual(b.tags.right + 0.5)
        // ...and the picker shows the whole name
        await page.locator('[data-page-foot]').getByRole('button', { name: `your tag: ${TAG24}, change it` }).click()
        await expect(page.locator('[data-page-foot]').getByRole('group', { name: 'your tags' })).toBeVisible()
        await page.keyboard.press('Escape')
        // an error showing: the device will not take the line
        await page.evaluate(() => {
          const real = Storage.prototype.setItem
          Storage.prototype.setItem = function (k, v) { if (/outbox/i.test(String(k))) throw new Error('full'); return real.call(this, k, v) }
        })
        await field(page).click()
        await page.keyboard.press('ControlOrMeta+Enter')
        await expect(page.locator('[data-page-foot] [role="alert"]')).toBeVisible()
        b = await check('error', { addKind: 'on' })
        expect(b.alert).not.toBeNull()
        await expect(field(page)).toHaveValue('some made-up words for the page')
        // a long day and feeling in the top line: cut, never over "focus"
        await page.evaluate(() => { document.querySelector('[data-page-stamp]').textContent = 'wednesday, september 23 · 10:14am · a made-up feeling with a very long name indeed, longer than any line could hold at this width' })
        b = await check('long top line', { addKind: 'on' })
        expect(b.stamp.right).toBeLessThanOrEqual(b.word.left + 0.5)
      })
    }

    test('the whole white is the page: a click anywhere on it is ready to type', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('some words')
      await page.locator('[data-frame] nav').getByRole('link', { name: 'threads' }).click()
      await expect(field(page)).not.toBeFocused()
      // far to the side of the column, and far below the words
      await page.mouse.click(1420, 600)
      await expect(field(page)).toBeFocused()
      await page.keyboard.type(' more')
      await expect(field(page)).toHaveValue('some words more')
    })

    test('the browser’s own undo and selection work on it, and it checks spelling', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).pressSequentially('first')
      await page.waitForTimeout(1100) // (a pause: undo goes back by what was typed since)
      await field(page).pressSequentially(' second')
      await page.keyboard.press('ControlOrMeta+a')
      expect(await field(page).evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([0, 12])
      await page.keyboard.press('ControlOrMeta+z')
      expect((await field(page).inputValue()).length).toBeLessThan(12)
      expect(await field(page).evaluate(el => el.spellcheck)).toBe(true)
      expect(await field(page).getAttribute('maxlength')).toBe('20000')
    })

    test('it takes 20,000 characters and no more', async ({ baseURL }) => {
      await open(baseURL)
      await field(page).fill('word '.repeat(4000))
      await field(page).press('End')
      await page.keyboard.type('x')
      expect((await field(page).inputValue()).length).toBe(20000)
      await expect(page.locator('[data-page-count]')).toHaveText('4000 words')
      expect((await draft(page)).text.length).toBe(20000)
      // the page scrolls on its own; the window and the sidebar do not move
      const s = await page.evaluate(() => ({ page: document.querySelector('[data-page-scroll]').scrollHeight > document.querySelector('[data-page-scroll]').clientHeight, side: document.querySelector('[data-scroll]').scrollTop }))
      expect(s.page).toBe(true)
      expect(s.side).toBe(0)
    })

    test('crossing 900px both ways while writing keeps the words and the cursor', async ({ baseURL }) => {
      await open(baseURL, [1200, 800])
      await field(page).pressSequentially('before and after the fold')
      await field(page).evaluate(el => el.setSelectionRange(6, 6))
      await page.setViewportSize({ width: 800, height: 800 })
      // a phone now: the words are in Today's own field
      await expect(page.locator('#today-write-field')).toHaveValue('before and after the fold')
      await page.setViewportSize({ width: 1200, height: 800 })
      await expect(field(page)).toHaveValue('before and after the fold')
      await expect(page).toHaveURL(/\/today$/)
      expect(await field(page).evaluate(el => el.selectionStart)).toBe(6)
      // and the other way: typed on the phone, there on the desktop
      await page.setViewportSize({ width: 800, height: 800 })
      await page.locator('#today-write-field').fill('typed while narrow')
      await page.setViewportSize({ width: 1200, height: 800 })
      await expect(field(page)).toHaveValue('typed while narrow')
    })

    test('what is open in the sidebar is still open after the window crosses 900px', async ({ baseURL }) => {
      await open(baseURL, [1200, 800], '/threads')
      await page.locator('[data-add-plus]').click()
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
      await page.setViewportSize({ width: 800, height: 800 })
      await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible()
      await page.setViewportSize({ width: 1200, height: 800 })
      await expect(page.locator('[data-frame]').getByRole('dialog', { name: 'add' })).toBeVisible()
    })

    test('"write" in the add sheet is this page', async ({ baseURL }) => {
      await open(baseURL, [1440, 900], '/threads')
      await page.locator('[data-add-plus]').click()
      await page.getByRole('dialog', { name: 'add' }).getByRole('button', { name: /write/ }).first().click()
      await expect(page.getByRole('dialog', { name: 'add' })).toHaveCount(0)
      await expect(field(page)).toBeFocused()
      await expect(page).toHaveURL(/\/threads$/)
    })

    test('two windows: the one not being typed in takes the other’s words, and its add', async ({ baseURL }) => {
      await open(baseURL)
      const other = await samplePage(browser, baseURL, { context: page.context() })
      await other.setViewportSize({ width: 1440, height: 900 })
      await go(other, '/today')
      await field(page).pressSequentially('typed in the first window')
      await expect(field(other)).toHaveValue('typed in the first window')
      // the first window is the one in use: it is never changed under the cursor
      await expect(field(page)).toHaveValue('typed in the first window')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(field(page)).toHaveValue('')
      await expect(field(other)).toHaveValue('')
    })

    test('words for another day never mix with the page’s', async ({ baseURL }) => {
      await open(baseURL, [1440, 900], '/data')
      await field(page).pressSequentially('today’s page')
      await page.locator('[data-frame] [data-view="calendar"]').click()
      await settle(page)
      await page.locator('[data-frame] [data-calendar] [data-day]').filter({ hasNot: page.locator('[disabled]') }).nth(8).click()
      await expect(page.locator('[data-frame] [data-day-page]')).toBeVisible()
      await page.locator('[data-add-entry]').click()
      // (phase 49c) that day's page, on the right; nothing in the sidebar writes
      await expect(page.locator('[data-frame] #line-field')).toHaveCount(0)
      const line = page.locator('[data-page] #page-pane-field')
      await expect(line).toBeVisible()
      await expect(line).toHaveValue('')
      await line.pressSequentially('for that other day')
      await page.waitForTimeout(600)
      await expect(field(page)).toHaveValue('today’s page')
      expect((await draft(page)).text).toBe('today’s page')
      await page.locator('[data-pane-back]').click()
      await expect(line).toHaveCount(0)
      await expect(field(page)).toHaveValue('today’s page')
      expect((await draft(page)).text).toBe('today’s page')
    })

    test('words left on the old desktop page come along: into the page when it is empty', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('loam_write_draft', JSON.stringify({ text: 'left on the old page', needId: 'rest', custom: null, image: null })) } })
      await go(page, '/today')
      await expect(field(page)).toHaveValue('left on the old page')
      await expect(page.locator('[data-page-foot]').getByRole('button', { name: /^need: rest/ })).toHaveAttribute('aria-pressed', 'true')
      expect(await page.evaluate(() => localStorage.getItem('loam_write_draft'))).toBeNull()
      await page.reload()
      await settle(page)
      await expect(field(page)).toHaveValue('left on the old page')
    })

    test('…and with "not saved" when the page already has words, with the picture named', async ({ baseURL }) => {
      page = await samplePage(browser, baseURL, { width: 1440, height: 900, insets: false })
      await page.addInitScript(([k]) => {
        if (sessionStorage.getItem('seeded')) return
        sessionStorage.setItem('seeded', '1')
        localStorage.setItem(k, JSON.stringify({ text: 'already on the new page', at: new Date().toISOString() }))
        localStorage.setItem('loam_write_draft', JSON.stringify({ text: 'left on the old page', needId: null, custom: null, image: 'https://pictures.example.test/notes/field.jpg?token=x' }))
      }, [DRAFT])
      await go(page, '/today')
      await expect(field(page)).toHaveValue('already on the new page')
      const aside = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]').map(a => a.text), `bloom.setAside.${UID}`)
      expect(aside).toEqual(['left on the old page', 'a picture was on your old page and could not come along: field.jpg'])
      expect(await page.evaluate(() => localStorage.getItem('loam_write_draft'))).toBeNull()
      // the quiet bar in the sidebar has them
      await expect(page.locator('[data-frame] [data-signal-bar]')).toBeVisible()
    })

    test('the keyboard goes through the sidebar, then the page', async ({ baseURL }) => {
      await open(baseURL)
      const order = await page.evaluate(() => {
        const frame = document.querySelector('[data-frame]')
        const main = document.querySelector('[data-page]')
        const stops = [...document.querySelectorAll('a[href], button:not([disabled]), textarea, input')].filter(el => el.offsetParent)
        const lastInFrame = Math.max(...stops.map((el, i) => (frame.contains(el) ? i : -1)))
        const firstInPage = stops.findIndex(el => main.contains(el))
        return { before: !!(frame.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING), lastInFrame, firstInPage, positive: stops.filter(el => el.tabIndex > 0).length }
      })
      expect(order.before).toBe(true)
      expect(order.firstInPage).toBeGreaterThan(order.lastInFrame)
      expect(order.positive).toBe(0)
      // within the page: focus, the words, the tags, add
      const names = await page.evaluate(() => [...document.querySelectorAll('[data-page] button, [data-page] textarea')].map(el => el.getAttribute('aria-label') || el.textContent.trim()))
      expect(names.slice(0, 3)).toEqual(['focus ⌘.', 'write about your day', 'on today'])
      await expect(page.getByRole('main', { name: 'your page' }).getByRole('textbox', { name: 'write about your day' })).toBeVisible()
    })

    test('reduced motion: nothing slides or fades in time', async ({ baseURL }) => {
      await open(baseURL)
      const t = await page.evaluate(() => ['[data-frame]', '[data-page-top]', '[data-page-foot]'].map(s => getComputedStyle(document.querySelector(s)).transitionDuration))
      // (the app's own reduced-motion rule sets every duration to a hundred-thousandth of a second)
      for (const d of t) for (const x of d.split(',')) expect(parseFloat(x)).toBeLessThan(0.001)
    })
  })
}
