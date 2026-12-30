/**
 * Phase 49c: what opens on the right side of a desktop.
 *
 * Something to read or answer opens on the right, over the page for words.
 * The page and its draft are kept: its words, its tags and the place of its
 * cursor. "back to your page ✕" and Escape return to it. Only one thing is
 * open at a time, and the row or tile it came from is marked in the sidebar.
 * The browser's back button closes what is open before it moves the sidebar.
 *
 *   an entry        its label line, the entry large, what already answers it,
 *                   and room to write under it, with its own draft
 *   a bloom         fills the right side in its own colour
 *   a day that passed   "+ add an entry" makes the right side that day's page
 *   "add to this"   from your day: on the right, the line above the writer
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js): every
 * word typed here is made up. Nothing typed is ever logged.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID, ago } from './lib/phoneSample.js'
import { go, settle } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const PLAIN = `bloom.lineDraft.${UID}`
const BACK = `bloom.threads.backDrafts.${UID}`
const stored = (page, k) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), k)
const DAY = ago(5)

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`the right side (${engineName})`, () => {
    let browser
    let page
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    test.afterEach(async () => { await page?.context().close() })

    const open = async (baseURL, path = '/threads', size = [1440, 900]) => {
      page = await samplePage(browser, baseURL, { width: size[0], height: size[1], insets: false })
      await go(page, path)
      return page
    }
    const main = p => p.locator('#desk-page-field')
    const pane = p => p.locator('[data-page] [data-page-pane]')
    const paneField = p => p.locator('[data-page] #page-pane-field')
    const card = p => p.locator('[data-page] [data-open-card]')
    const frame = p => p.locator('[data-frame]')
    // half a page, with a tag, and the cursor in the middle of it
    const halfAPage = async p => {
      await main(p).click()
      await main(p).pressSequentially('half a page of made-up words')
      await p.locator('[data-page-foot]').getByRole('button', { name: 'on today' }).click()
      await main(p).focus()
      await p.evaluate(() => document.querySelector('#desk-page-field').setSelectionRange(6, 6))
    }
    const pageKept = async p => {
      await expect(main(p)).toHaveValue('half a page of made-up words')
      await expect(p.locator('[data-page-foot]').getByRole('button', { name: 'on today' })).toHaveAttribute('aria-pressed', 'true')
      const d = await stored(p, PLAIN)
      expect(d.text).toBe('half a page of made-up words')
      expect(d.onToday).toBe(true)
    }
    const cursorBack = async p => {
      await expect(main(p)).toBeFocused()
      expect(await p.evaluate(() => { const el = document.querySelector('#desk-page-field'); return [el.selectionStart, el.selectionEnd] })).toEqual([6, 6])
    }
    const byDay = async p => {
      const part = frame(p).locator('[data-part="day"] > button').first()
      if (await part.getAttribute('aria-expanded') !== 'true') await part.click()
      await expect(frame(p).locator('[data-by-day]')).toBeVisible()
    }
    const openEntry = async (p, id) => {
      const row = frame(p).locator(`[data-entry="${id}"]`).first()
      await row.scrollIntoViewIfNeeded()
      await row.locator('button').first().click()
      await expect(pane(p)).toBeVisible()
      // (this entry, not whatever was open before it)
      await expect.poll(() => p.evaluate(() => document.querySelector('style[data-side-mark]')?.textContent || '')).toContain(`[data-entry="${id}"]`)
    }
    const openBloom = async (p, id) => {
      const tile = frame(p).locator(`[data-wall-id="${id}"] button, [data-bloom-tile="${id}"] button`).first()
      await tile.scrollIntoViewIfNeeded()
      await tile.click()
      await expect(card(p)).toBeVisible()
    }
    const openDay = async p => {
      await frame(p).locator('[data-view="calendar"]').click()
      await settle(p)
      await frame(p).locator(`[data-calendar] [data-day="${DAY}"]`).click()
      await expect(frame(p).locator('[data-day-page]')).toBeVisible()
    }

    test('an entry opens on the right: its label, the entry large, what answers it, and room to write under it', async ({ baseURL }) => {
      await open(baseURL)
      await halfAPage(page)
      await byDay(page)
      await openEntry(page, 'o-3')
      // the label line, and the way back
      await expect(page.locator('[data-pane-label]')).toHaveText(/^you, 9 days ago · [a-z]{3} \d+ · fine · kids$/)
      await expect(page.locator('[data-pane-back]')).toHaveText(/back to your page/)
      // the entry, large; what already answers it; the question; the writer, focused
      const entry = page.locator('[data-pane-entry]')
      await expect(entry).toHaveText('the meeting ran over and i let it. wrote the list afterwards instead of during.')
      expect(await entry.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['29px', '600'])
      await expect(page.locator('[data-pane-answer]')).toHaveText(/i remember the walk more than the meeting\./)
      await expect(pane(page).getByText('what do you see now?')).toBeVisible()
      await expect(paneField(page)).toBeFocused()
      await expect(page.locator('[data-pane-add]')).toHaveText(/^add under it/)
      await expect(page.locator('[data-pane-add]')).toBeDisabled()
      // the entry's own tag is already on
      await expect(pane(page).getByRole('button', { name: /^your tag: kids/ })).toHaveAttribute('aria-pressed', 'true')
      // it covers the page, level with the sidebar's lines, and the sidebar is as it was
      const lines = await page.evaluate(() => {
        const b = s => { const r = document.querySelector(s).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
        return { pane: b('[data-page-pane]'), page: b('[data-page]'), top: b('[data-pane-top]'), foot: b('[data-pane-foot]'), sideTop: b('[data-frame] [class*="phoneTop"]'), bar: document.querySelector('[data-add-plus]').closest('nav').getBoundingClientRect().top }
      })
      expect(lines.pane).toEqual(lines.page)
      expect(Math.abs(lines.top.bottom - lines.sideTop.bottom)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(lines.foot.top - lines.bar)).toBeLessThanOrEqual(0.5)
      await expect(page).toHaveURL(/\/threads$/)
      // its row in the sidebar is ink
      const row = frame(page).locator('[data-entry="o-3"]').first()
      expect(await row.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(12, 12, 16)')
      expect(await frame(page).locator('[data-entry="o-4"]').first().evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(12, 12, 16)')
      // the page behind it has its words and tags, and takes no keys
      await pageKept(page)
      await page.keyboard.type('an answer')
      await expect(paneField(page)).toHaveValue('an answer')
      await expect(main(page)).toHaveValue('half a page of made-up words')
      // Escape returns to the page, the cursor where it was; the row is no longer marked
      await page.keyboard.press('Escape')
      await expect(pane(page)).toHaveCount(0)
      await cursorBack(page)
      await expect(page.locator('style[data-side-mark]')).toHaveCount(0)
      await expect.poll(() => row.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(12, 12, 16)')
      await pageKept(page)
    })

    test('an answer has its own draft, kept per entry, and "add under it" puts it under the entry at once', async ({ baseURL }) => {
      await open(baseURL)
      await halfAPage(page)
      await byDay(page)
      await openEntry(page, 'o-3')
      await paneField(page).pressSequentially('what i see now')
      expect((await stored(page, BACK))['o-3']).toBe('what i see now')
      await pageKept(page)
      // back to the page, then another entry: its own, empty
      await page.locator('[data-pane-back]').click()
      await expect(pane(page)).toHaveCount(0)
      await cursorBack(page)
      await openEntry(page, 'o-4')
      await expect(paneField(page)).toHaveValue('')
      await paneField(page).pressSequentially('for the other one')
      // the first again: its words are there (only one thing is open at a time)
      await openEntry(page, 'o-3')
      await expect(pane(page)).toHaveCount(1)
      await expect(page.locator('[data-pane-entry]')).toHaveText(/the meeting ran over/)
      await expect(paneField(page)).toHaveValue('what i see now')
      expect(await stored(page, BACK)).toEqual({ 'o-3': 'what i see now', 'o-4': 'for the other one' })
      // a reload keeps the screen and the drafts
      await page.reload()
      await expect(page).toHaveURL(/\/threads$/)
      await expect(main(page)).toHaveValue('half a page of made-up words')
      await byDay(page)
      await openEntry(page, 'o-3')
      await expect(paneField(page)).toHaveValue('what i see now')
      // ⌘↵ adds it under the entry: here, and in the sidebar; the field empties and the cursor stays
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(paneField(page)).toBeFocused()
      await expect(page.locator('[data-pane-answer]')).toHaveCount(2)
      await expect(page.locator('[data-pane-answer]').last()).toHaveText(/you, today\s*what i see now/)
      await expect(frame(page).locator('[data-entry="o-3"]').first()).toContainText('what i see now')
      expect(await stored(page, BACK)).toEqual({ 'o-4': 'for the other one' })
      // never the page's draft
      await pageKept(page)
    })

    test('a bloom fills the right side in its own colour; only one thing is open at a time', async ({ baseURL }) => {
      await open(baseURL, '/threads/blooms')
      await halfAPage(page)
      await openBloom(page, 'b-quote')
      await expect(frame(page).locator('[data-open-card]')).toHaveCount(0)
      const c = await card(page).evaluate(el => { const r = el.getBoundingClientRect(); const p = document.querySelector('[data-page]').getBoundingClientRect(); return { same: Math.abs(r.left - p.left) < 1 && Math.abs(r.right - p.right) < 1 && Math.abs(r.top - p.top) < 1 && Math.abs(r.bottom - p.bottom) < 1, bg: getComputedStyle(el).backgroundColor } })
      expect(c.same).toBe(true)
      expect(c.bg).toBe('rgb(12, 12, 16)')
      // its words large, in the centre
      const words = card(page).locator('p').first()
      const size = await words.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
      expect(size).toBeGreaterThanOrEqual(54)
      expect(size).toBeLessThanOrEqual(68)
      const mid = await words.evaluate(el => { const r = el.getBoundingClientRect(); const p = document.querySelector('[data-page]').getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - (p.left + p.right) / 2) })
      expect(mid).toBeLessThanOrEqual(1)
      await expect(card(page).getByRole('button', { name: /back to your page/ })).toBeVisible()
      await expect(card(page).getByRole('button', { name: 'edit' })).toBeVisible()
      // a click on it does not close it (that is a phone's tap)
      await words.click()
      await expect(card(page)).toBeVisible()
      // the page behind it is kept, and takes no keys
      await pageKept(page)
      // another bloom: in its place
      await openBloom(page, 'b-link')
      await expect(card(page)).toHaveCount(1)
      await expect(card(page)).toHaveAttribute('data-open-card', 'b-link')
      await expect(card(page).locator('[data-read-it]')).toBeVisible()
      await expect(card(page).locator('[data-read-it]')).toHaveText(/^read it/)
      // a photo, whole; a sound with its player
      await openBloom(page, 'b-photo')
      const photo = await card(page).locator('figure > div').first().boundingBox()
      const p = await page.locator('[data-page]').boundingBox()
      expect(photo.x).toBeGreaterThanOrEqual(p.x)
      expect(photo.x + photo.width).toBeLessThanOrEqual(p.x + p.width + 0.5)
      expect(photo.y + photo.height).toBeLessThanOrEqual(900)
      expect(photo.height).toBeGreaterThan(300)
      await openBloom(page, 'b-sound')
      await expect(card(page).getByRole('button', { name: /play|pause/i }).first()).toBeVisible()
      // "back to your page ✕" returns, the cursor where it was
      await card(page).getByRole('button', { name: /back to your page/ }).click()
      await expect(card(page)).toHaveCount(0)
      await cursorBack(page)
      // nothing here writes about a bloom (its line would be hidden on the phone's day page)
      await openBloom(page, 'b-quote')
      await expect(card(page).getByRole('button', { name: /write about it/ })).toHaveCount(0)
      // Escape returns too
      await page.keyboard.press('Escape')
      await expect(card(page)).toHaveCount(0)
      await pageKept(page)
    })

    test('"on today" in a card is drawn in the card’s own colours, with no box round it', async ({ baseURL }) => {
      await open(baseURL, '/threads/blooms')
      const read = () => card(page).evaluate(el => {
        const group = el.querySelector('[role="group"][aria-label="today"]')
        const chip = group.querySelector('button')
        const edit = [...el.querySelectorAll('button')].find(b => b.textContent.trim() === 'edit')
        const r = x => x.getBoundingClientRect()
        const g = getComputedStyle(group)
        const c = getComputedStyle(chip)
        return {
          pressed: chip.getAttribute('aria-pressed'), groupBg: g.backgroundColor, groupPad: g.padding, margin: c.margin,
          sameBox: r(group).width === r(chip).width && r(group).height === r(chip).height,
          level: Math.abs((r(chip).top + r(chip).bottom) / 2 - (r(edit).top + r(edit).bottom) / 2),
          color: c.color, bg: c.backgroundColor, shadow: c.boxShadow,
        }
      })
      const GROUND = 'rgb(246, 245, 240)'
      const INK = 'rgb(12, 12, 16)'
      // a dark card (ink): on is filled with the ground colour, ink words
      await openBloom(page, 'b-quote')
      let chip = await read()
      expect(chip).toMatchObject({ pressed: 'true', groupBg: 'rgba(0, 0, 0, 0)', groupPad: '0px', margin: '0px', sameBox: true, color: INK, bg: GROUND })
      expect(chip.level).toBeLessThanOrEqual(0.5)
      // …and off is an outline and words in the ground colour
      await card(page).getByRole('button', { name: 'take off today' }).click()
      await expect(card(page).getByRole('button', { name: 'put on today' })).toBeVisible()
      // (with reduced motion a change still takes a moment to be the computed one)
      await expect.poll(async () => (await read()).bg).toBe('rgba(0, 0, 0, 0)')
      chip = await read()
      expect(chip).toMatchObject({ pressed: 'false', color: GROUND, bg: 'rgba(0, 0, 0, 0)', margin: '0px', sameBox: true })
      expect(chip.shadow).toContain(GROUND)
      // a light card (pink): as it is everywhere else
      await openBloom(page, 'b-entry')
      chip = await read()
      expect(chip).toMatchObject({ pressed: 'true', groupBg: 'rgba(0, 0, 0, 0)', groupPad: '0px', margin: '0px', sameBox: true, color: GROUND, bg: INK })
      await card(page).getByRole('button', { name: 'take off today' }).click()
      await expect(card(page).getByRole('button', { name: 'put on today' })).toBeVisible()
      await expect.poll(async () => (await read()).bg).toBe('rgba(0, 0, 0, 0)')
      chip = await read()
      expect(chip).toMatchObject({ pressed: 'false', color: INK, bg: 'rgba(0, 0, 0, 0)' })
      expect(chip.shadow).toContain('rgba(12, 12, 16, 0.4)')
    })

    test('in the row that turns to ink every mood’s mark can still be seen, and a good one stays red', async ({ baseURL }) => {
      await open(baseURL)
      await byDay(page)
      const marks = id => frame(page).locator(`[data-entry="${id}"]`).first().evaluate(el => [...el.querySelectorAll('[data-mood]')].map(m => {
        const c = getComputedStyle(m)
        return { mood: m.getAttribute('data-mood'), bg: c.backgroundColor, border: `${c.borderTopWidth} ${c.borderTopColor}` }
      }))
      // (the row has turned to ink once its marks have: read a moment too soon,
      // a mark is still part-way there, even with reduced motion)
      const turned = (id, bg) => expect.poll(async () => (await marks(id))[0]?.bg).toBe(bg)
      // fine (and an answer under the row)
      await openEntry(page, 'o-3')
      await turned('o-3', 'rgba(246, 245, 240, 0.45)')
      for (const m of await marks('o-3')) expect(m).toMatchObject({ mood: 'mid', bg: 'rgba(246, 245, 240, 0.45)' })
      expect((await marks('o-3')).length).toBeGreaterThanOrEqual(1)
      // bad: hollow, in the ground colour
      await openEntry(page, 'o-5')
      await expect.poll(async () => (await marks('o-5'))[0]?.border).toMatch(/^1(\.\d+)?px rgb\(246, 245, 240\)$/)
      expect((await marks('o-5'))[0]).toMatchObject({ mood: 'bad', bg: 'rgba(0, 0, 0, 0)' })
      // good: red, as it is everywhere
      await openEntry(page, 'o-4')
      await turned('o-4', 'rgb(255, 59, 20)')
      expect((await marks('o-4'))[0]).toMatchObject({ mood: 'good', bg: 'rgb(255, 59, 20)' })
      // none given
      await openEntry(page, 't-2')
      await turned('t-2', 'rgba(246, 245, 240, 0.45)')
      expect((await marks('t-2'))[0]).toMatchObject({ mood: 'none', bg: 'rgba(246, 245, 240, 0.45)' })
      // and closed again they are as they were
      await page.keyboard.press('Escape')
      await expect(pane(page)).toHaveCount(0)
      await expect.poll(async () => (await marks('t-2'))[0].bg).toBe('rgba(12, 12, 16, 0.3)')
    })

    test('an entry and a bloom are never open together', async ({ baseURL }) => {
      await open(baseURL)
      await byDay(page)
      await openEntry(page, 'o-3')
      // a small bloom in the same list
      const tile = frame(page).locator('[data-small-bloom] button').first()
      await tile.scrollIntoViewIfNeeded()
      await tile.click()
      await expect(card(page)).toBeVisible()
      await expect(pane(page)).toHaveCount(0)
      await openEntry(page, 'o-4')
      await expect(card(page)).toHaveCount(0)
      await expect(pane(page)).toHaveCount(1)
      await expect(page.locator('[data-pane-entry]')).toHaveText(/the light came in sideways/)
    })

    test('a past day: "+ add an entry" makes the right side that day’s page, with its own draft', async ({ baseURL }) => {
      await open(baseURL, '/data')
      await halfAPage(page)
      await openDay(page)
      await page.locator('[data-add-entry]').click()
      await expect(pane(page)).toBeVisible()
      await expect(pane(page)).toHaveAttribute('data-page-pane', 'day')
      await expect(page.locator('[data-pane-label]')).toHaveText(/^for [a-z]+day, december \d+$/)
      await expect(page.locator('[data-pane-add]')).toHaveText(/^add to december \d+/)
      await expect(paneField(page)).toBeFocused()
      // nothing in the sidebar is a writer; the day is still open there
      await expect(frame(page).locator('#line-field')).toHaveCount(0)
      await expect(frame(page).locator('[data-day-page]')).toBeVisible()
      await expect(page).toHaveURL(/\/data$/)
      await paneField(page).pressSequentially('written for that day')
      expect((await stored(page, `${PLAIN}.for.${DAY}`)).text).toBe('written for that day')
      await pageKept(page)
      // leaving the day in the sidebar does not throw its page away
      await frame(page).locator('[data-day-page]').getByRole('button', { name: /^close/ }).click()
      await expect(frame(page).locator('[data-day-page]')).toHaveCount(0)
      await expect(paneField(page)).toHaveValue('written for that day')
      // back to the page and to the day again: the words are there
      await page.locator('[data-pane-back]').click()
      await cursorBack(page)
      await openDay(page)
      await page.locator('[data-add-entry]').click()
      await expect(paneField(page)).toHaveValue('written for that day')
      // added: it is that day's, shows in the day at once, and the field empties
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(frame(page).locator('[data-day-page]')).toContainText('written for that day')
      expect(await stored(page, `${PLAIN}.for.${DAY}`)).toBeNull()
      await pageKept(page)
    })

    test('"add to this" in your day opens on the right, the line above the writer, with its own draft', async ({ baseURL }) => {
      await open(baseURL, '/today')
      await halfAPage(page)
      const row = frame(page).locator('[data-line-id="t-1"]')
      await row.scrollIntoViewIfNeeded()
      await row.getByRole('button', { name: /^more/ }).click()
      await row.getByRole('button', { name: /add to this/ }).click()
      await expect(pane(page)).toBeVisible()
      await expect(frame(page).locator('#line-field')).toHaveCount(0)
      await expect(page).toHaveURL(/\/today$/)
      await expect(page.locator('[data-pane-entry]')).toHaveText('up before the alarm. the street was still blue.')
      await expect(page.locator('[data-pane-label]')).toHaveText(/^you, today · /)
      await paneField(page).pressSequentially('and then the kettle')
      expect((await stored(page, `${PLAIN}.adds.t-1`)).text).toBe('and then the kettle')
      await pageKept(page)
      await paneField(page).press('ControlOrMeta+Enter')
      await expect(paneField(page)).toHaveValue('')
      await expect(frame(page).locator('#your-day')).toContainText('and then the kettle')
      await expect(page.locator('[data-pane-answer]')).toHaveText(/and then the kettle/)
      expect(await stored(page, `${PLAIN}.adds.t-1`)).toBeNull()
      await pageKept(page)
    })

    test('drafts never mix: today’s page, a past day’s, an answer to an entry, an addition to a line', async ({ baseURL }) => {
      await open(baseURL, '/today')
      await halfAPage(page)
      const row = frame(page).locator('[data-line-id="t-2"]')
      await row.scrollIntoViewIfNeeded()
      await row.getByRole('button', { name: /^more/ }).click()
      await row.getByRole('button', { name: /add to this/ }).click()
      await paneField(page).pressSequentially('an addition')
      await frame(page).locator('nav').getByRole('link', { name: 'threads' }).click()
      await byDay(page)
      await openEntry(page, 'o-5')
      await paneField(page).pressSequentially('an answer')
      await frame(page).locator('nav').getByRole('link', { name: 'data' }).click()
      await openDay(page)
      await page.locator('[data-add-entry]').click()
      await expect(pane(page)).toHaveAttribute('data-page-pane', 'day')
      await paneField(page).pressSequentially('for a past day')
      await page.reload()
      await expect(main(page)).toHaveValue('half a page of made-up words')
      expect((await stored(page, PLAIN)).text).toBe('half a page of made-up words')
      expect((await stored(page, `${PLAIN}.adds.t-2`)).text).toBe('an addition')
      expect((await stored(page, BACK))['o-5']).toBe('an answer')
      expect((await stored(page, `${PLAIN}.for.${DAY}`)).text).toBe('for a past day')
    })

    test('the browser’s back button closes what is open on the right before it moves the sidebar', async ({ baseURL }) => {
      await open(baseURL, '/today')
      await frame(page).locator('nav').getByRole('link', { name: 'threads' }).click()
      await expect(page).toHaveURL(/\/threads$/)
      await halfAPage(page)
      await byDay(page)
      await openEntry(page, 'o-3')
      await expect(page).toHaveURL(/\/threads$/)
      await page.goBack()
      await expect(pane(page)).toHaveCount(0)
      await expect(page).toHaveURL(/\/threads$/)
      await expect(frame(page).locator('[data-by-day]')).toBeVisible()
      await cursorBack(page)
      // closed with its own button: back then moves the sidebar, once
      await openEntry(page, 'o-3')
      await page.locator('[data-pane-back]').click()
      await expect(pane(page)).toHaveCount(0)
      // a bloom's card the same
      const tile = frame(page).locator('[data-small-bloom] button').first()
      await tile.scrollIntoViewIfNeeded()
      await tile.click()
      await expect(card(page)).toBeVisible()
      // (its step in the history follows the step back over the entry's, which
      // the browser makes a moment after the entry closed: quicker than a hand)
      await expect.poll(() => page.evaluate(() => String(history.state?.usr?.side || '').split(':')[0])).toBe('card')
      await page.goBack()
      await expect(card(page)).toHaveCount(0)
      await expect(page).toHaveURL(/\/threads$/)
      await page.goBack()
      await expect(page).toHaveURL(/\/today$/)
      await pageKept(page)
    })

    test('Escape closes one thing at a time; ⌘. does nothing while the page is covered', async ({ baseURL }) => {
      await open(baseURL)
      await byDay(page)
      await openEntry(page, 'o-3')
      await pane(page).getByRole('button', { name: 'add a need' }).click()
      await expect(pane(page).getByRole('group', { name: 'your needs' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(pane(page).getByRole('group', { name: 'your needs' })).toHaveCount(0)
      await expect(pane(page)).toBeVisible()
      await page.keyboard.press('ControlOrMeta+.')
      await expect(page.locator('[data-desk-page]')).not.toHaveAttribute('data-focus', '')
      await expect(frame(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(pane(page)).toHaveCount(0)
      await expect(main(page)).toBeFocused()
      // and focus works again on the page
      await page.keyboard.press('ControlOrMeta+.')
      await expect(page.locator('[data-desk-page]')).toHaveAttribute('data-focus', '')
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-desk-page]')).not.toHaveAttribute('data-focus', '')
    })

    test('an entry’s edit is on the right too', async ({ baseURL }) => {
      await open(baseURL)
      await byDay(page)
      await openEntry(page, 'o-4')
      await page.locator('[data-pane-edit-open]').click()
      const editor = page.locator('[data-pane-edit]')
      await expect(editor.locator('textarea').first()).toHaveValue('the light came in sideways and nobody needed anything for eleven minutes.')
      await expect(editor.getByRole('button', { name: /delete/ })).toBeVisible()
      // Escape leaves the editor, not the entry
      await editor.locator('textarea').first().press('Escape')
      await expect(editor).toHaveCount(0)
      await expect(pane(page)).toBeVisible()
    })

    test('crossing 900px with something open keeps the words, and it is open again', async ({ baseURL }) => {
      await open(baseURL)
      await halfAPage(page)
      await byDay(page)
      await openEntry(page, 'o-3')
      await paneField(page).pressSequentially('kept across')
      await page.setViewportSize({ width: 800, height: 900 })
      await expect(frame(page)).toHaveCount(0)
      await page.setViewportSize({ width: 1440, height: 900 })
      await expect(pane(page)).toBeVisible()
      await expect(paneField(page)).toHaveValue('kept across')
      await expect(page.locator('[data-pane-entry]')).toHaveText(/the meeting ran over/)
      await page.keyboard.press('Escape')
      await expect(pane(page)).toHaveCount(0)
      await pageKept(page)
      // a bloom's card too
      const tile = frame(page).locator('[data-small-bloom] button').first()
      await tile.scrollIntoViewIfNeeded()
      await tile.click()
      await expect(card(page)).toBeVisible()
      const id = await card(page).getAttribute('data-open-card')
      await page.setViewportSize({ width: 800, height: 900 })
      await expect(page.locator(`[data-open-card="${id}"]`)).toBeVisible()
      await page.setViewportSize({ width: 1440, height: 900 })
      await expect(card(page)).toHaveAttribute('data-open-card', id)
    })

    test('the write screen’s address, on a desktop, opens on the right and not in the sidebar', async ({ baseURL }) => {
      await open(baseURL, '/line')
      await expect(page).toHaveURL(/\/today$/)
      await expect(frame(page).locator('#line-field')).toHaveCount(0)
      await expect(main(page)).toBeVisible()
    })

    for (const [width, height] of [[900, 700], [1100, 800], [1440, 900], [1920, 1200]]) {
      test(`${width}x${height}: with an entry open nothing overflows sideways and the lines meet`, async ({ baseURL }) => {
        await open(baseURL, '/threads', [width, height])
        await byDay(page)
        await openEntry(page, 'o-3')
        await paneField(page).pressSequentially('some made-up words under it')
        const l = await page.evaluate(() => {
          const b = s => { const r = document.querySelector(s).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width } }
          const sc = document.querySelector('[data-pane-scroll]')
          return { top: b('[data-pane-top]'), foot: b('[data-pane-foot]'), sideTop: b('[data-frame] [class*="phoneTop"]'), bar: document.querySelector('[data-add-plus]').closest('nav').getBoundingClientRect().top, field: b('#page-pane-field'), page: b('[data-page]'), sideways: document.documentElement.scrollWidth - window.innerWidth, paneSideways: sc.scrollWidth - sc.clientWidth, add: b('[data-pane-add]'), tags: b('[data-pane-foot] [role="group"]') }
        })
        expect(Math.abs(l.top.bottom - l.sideTop.bottom)).toBeLessThanOrEqual(0.5)
        expect(Math.abs(l.foot.top - l.bar)).toBeLessThanOrEqual(0.5)
        expect(Math.abs(l.foot.bottom - height)).toBeLessThanOrEqual(0.5)
        expect(l.sideways).toBeLessThanOrEqual(0)
        expect(l.paneSideways).toBeLessThanOrEqual(0)
        expect(l.field.width).toBeLessThanOrEqual(660)
        expect(Math.abs((l.field.left - l.page.left) - (l.page.right - l.field.right))).toBeLessThanOrEqual(1)
        expect(l.tags.right).toBeLessThanOrEqual(l.add.left + 0.5)
      })
    }
  })
}
