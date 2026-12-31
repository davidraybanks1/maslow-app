/**
 * Phase 52: thorns.
 *
 * 52a: thorns are only there for an account that has them switched on
 * (users.thorns_on). For everyone else the app is as it was: nothing is
 * asked of the new tables, on any screen. (That nothing looks different is
 * the phone comparison's: phone-same.spec.js, whose account has no such
 * column.)
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 * Nothing typed or shown is ever logged: counts and table names only.
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage, UID, ago, at } from './lib/phoneSample.js'
import { SCENES, go } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 240_000, mode: 'parallel' })
const PARTS = 4

const NEW_TABLES = /\/rest\/v1\/(thorns|beliefs)\b/
// the account's row as the database gives it: before the migration (no such
// column), and after it for someone who does not have thorns
const ACCOUNTS = [['the column is not there', null], ['switched off', { thorns_on: false }], ['nothing but true is on', { thorns_on: null }]]

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`without thorns (${engineName})`, () => {
    let browser
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })

    for (const [name, user] of ACCOUNTS) {
      // (each screen on a page of its own, as the scenes expect; in parts,
      // so they can run side by side)
      for (let part = 0; part < PARTS; part++) {
        test(`${name}: no screen asks anything of the new tables, part ${part + 1} of ${PARTS}`, async ({ baseURL }) => {
          let seen = 0
          for (const [scene, to] of SCENES.filter((_, i) => i % PARTS === part)) {
            const page = await samplePage(browser, baseURL, { more: user ? { user } : null })
            const asked = []
            let rest = 0
            page.on('request', req => { if (NEW_TABLES.test(req.url())) asked.push(new URL(req.url()).pathname); else if (req.url().includes('/rest/v1/')) rest += 1 })
            await to(page)
            // (the screen did talk to the server: this is not an empty page)
            expect(rest, scene).toBeGreaterThan(0)
            expect(asked, scene).toEqual([])
            // nor is anything of a thorn kept on the phone
            const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => /thorn|belief/i.test(k)))
            expect(keys, scene).toEqual([])
            const on = await page.evaluate(() => JSON.parse(localStorage.getItem('maslow_state') || '{}').thornsOn)
            expect(on === true, scene).toBe(false)
            seen += 1
            await page.context().close()
          }
          expect(seen).toBeGreaterThan(0)
        })
      }
    }
  })
}

/* ── 52b: writing one ─────────────────────────────────────────────────────
   An account with thorns switched on. Nobody is signed in to the made-up
   server, so what is kept waits on the phone (the outbox), which is where
   these tests look. Every word typed is made up. */

const ON = { state: s => ({ ...s, thornsOn: true }), user: { thorns_on: true } }
const PAGE_DRAFT = `bloom.lineDraft.${UID}`
const THORN_DRAFT = `bloom.thornDraft.${UID}`
const OUTBOX = `bloom.outbox.${UID}`
const stored = (page, k) => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null'), k)
const INK = 'rgb(12, 12, 16)'
const GROUND = 'rgb(246, 245, 240)'
const bg = loc => loc.evaluate(el => getComputedStyle(el).backgroundColor)
const flow = page => page.locator('[data-thorn-flow]')
const thoughtField = page => page.locator('[data-thorn-thought]')
const atStep = (page, n) => expect(flow(page)).toHaveAttribute('data-step', String(n))
const nextStep = page => page.locator('[data-thorn-next]').click()
// what the outbox holds, as kinds and a few facts: never the words
const waitingOps = async page => ((await stored(page, OUTBOX)) || []).map(o => ({ kind: o.kind, id: o.id, looked: !!o.row?.looked_at, rose: o.row?.rose_id || null, anchor: !!o.row?.anchor }))
// nothing on the screen is wider than it, smaller than 12px, or cut off at the side
async function fits(page, name) {
  const bad = await page.evaluate(() => {
    const root = document.querySelector('[data-thorn-flow]') || document.querySelector('[data-thorn-opened]') || document.querySelector('[data-open-card]') || document.body
    const w = document.documentElement.clientWidth
    const out = []
    if (document.documentElement.scrollWidth > w) out.push('the page scrolls sideways')
    for (const el of root.querySelectorAll('*')) {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || cs.position === 'absolute' && cs.clip !== 'auto') continue
      if (r.right > w + 0.5 || r.left < -0.5) out.push(`${el.tagName.toLowerCase()} runs off the side`)
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())
      if (own && parseFloat(cs.fontSize) < 12) out.push(`${el.tagName.toLowerCase()} is under 12px`)
    }
    return [...new Set(out)]
  })
  expect(bad, name).toEqual([])
}

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    test.describe(`writing a thorn (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path = '/line', more = ON) => {
        page = await samplePage(browser, baseURL, { width, height, more })
        await go(page, path)
        return page
      }
      const box = p => p.locator('[data-thorn-box]')
      const thought = p => p.locator('[data-thorn-thought]')

      test('the box: on the write screen in the middle of the top bar, on Today before "add"', async ({ baseURL }) => {
        await open(baseURL)
        const b = box(page)
        await expect(b).toBeVisible()
        await expect(b).toHaveAttribute('aria-pressed', 'false')
        await expect(b).toHaveText('thorn')
        const look = await b.evaluate(el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { h: r.height, mid: r.left + r.width / 2, border: cs.borderTopWidth, style: cs.borderTopStyle, radius: cs.borderTopLeftRadius, colour: cs.borderTopColor, mark: !!el.querySelector('[data-thorn-mark]') } })
        expect(look.h).toBe(39)
        // (1.5px in the stylesheet; an engine draws and reports whole pixels at this scale)
        expect(['1.5px', '1px', '2px']).toContain(look.border)
        expect(await b.evaluate(el => [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } }).filter(r => r.selectorText && el.matches(r.selectorText) && /border[^;]*1\.5px/.test(r.cssText)).length)).toBeGreaterThan(0)
        expect(look.style).toBe('solid')
        expect(look.radius).toBe('0px')
        expect(look.colour).toBe(INK)
        expect(look.mark).toBe(true)
        expect(Math.abs(look.mid - width / 2)).toBeLessThanOrEqual(0.5)
        // it does not touch "close" or "add"
        const [close, add, mine] = await Promise.all([page.getByRole('button', { name: '✕ close' }).boundingBox(), page.getByRole('button', { name: 'add', exact: true }).boundingBox(), b.boundingBox()])
        expect(mine.x).toBeGreaterThanOrEqual(close.x + close.width + 6)
        expect(mine.x + mine.width).toBeLessThanOrEqual(add.x - 6)

        await go(page, '/today')
        const head = page.locator('[data-today-write] [data-section-head]')
        await head.scrollIntoViewIfNeeded()
        const order = await head.evaluate(el => [...el.querySelectorAll('button')].map(x => x.textContent.trim()))
        expect(order).toEqual(['thorn', 'add'])
        const t = await head.locator('[data-thorn-box]').boundingBox()
        expect(t.height).toBe(39)
        // the row is as tall as it was
        const tall = (await head.boundingBox()).height
        await page.context().close()
        await open(baseURL, '/today', {})
        const plain = page.locator('[data-today-write] [data-section-head]')
        await plain.scrollIntoViewIfNeeded()
        expect((await plain.boundingBox()).height).toBe(tall)
      })

      test('it is not there when adding to a line or writing for a day that has passed', async ({ baseURL }) => {
        await open(baseURL, '/today')
        const row = page.locator('[data-line-id]').first()
        await row.scrollIntoViewIfNeeded()
        const more = row.getByRole('button', { name: /^more/ })
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
        await row.getByRole('button', { name: /add to this/ }).click()
        await expect(page.locator('#line-field')).toBeVisible()
        await expect(box(page)).toHaveCount(0)

        await go(page, '/today')
        await page.evaluate(() => { history.pushState({ usr: { forDay: '2026-12-20' }, key: 'past1', idx: (history.state?.idx || 0) + 1 }, '', '/line'); window.dispatchEvent(new PopStateEvent('popstate', { state: history.state })) })
        await expect(page.locator('[data-for-day="2026-12-20"]')).toBeVisible()
        await expect(box(page)).toHaveCount(0)
      })

      test('tapping it turns the page to ink with the words typed, and tapping again takes them back: never in both', async ({ baseURL }) => {
        await open(baseURL)
        await page.locator('#line-field').fill('made-up words about a day')
        await page.getByRole('button', { name: 'on today' }).click()
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words about a day')
        const theme = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute('content'))
        const before = await theme()

        await box(page).click()
        await expect(flow(page)).toBeVisible()
        await atStep(page, 1)
        await expect.poll(() => bg(flow(page))).toBe(INK)
        await expect(thought(page)).toHaveValue('made-up words about a day')
        await expect(thought(page)).toBeFocused()
        await expect(box(page)).toHaveAttribute('aria-pressed', 'true')
        await expect.poll(() => bg(box(page))).toBe(GROUND)
        await expect(page.locator('[data-thorn-next]')).toHaveText('next →')
        await expect(page.getByRole('button', { name: 'on today' })).toHaveCount(0)
        await expect(page.getByRole('heading', { name: 'what’s the thought?' })).toBeVisible()
        // moved, not copied
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('made-up words about a day')
        // the status bar follows the page where the browser lets it
        expect((await theme()).toLowerCase()).toBe('#0c0c10')
        // no bottom bar
        await expect(page.getByRole('link', { name: 'threads' })).toHaveCount(0)
        // the box is in the same place on and off
        const onAt = await box(page).boundingBox()
        expect(Math.abs(onAt.x + onAt.width / 2 - width / 2)).toBeLessThanOrEqual(0.5)

        await thought(page).fill('made-up words about a day, and more')
        await box(page).click()
        await expect(flow(page)).toHaveCount(0)
        await expect(page.locator('#line-field')).toHaveValue('made-up words about a day, and more')
        await expect(page.locator('#line-field')).toBeFocused()
        await expect(page.getByRole('button', { name: 'add', exact: true })).toBeVisible()
        // its tag came back with it
        await expect(page.getByRole('button', { name: 'on today' })).toHaveAttribute('aria-pressed', 'true')
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words about a day, and more')
        expect(await theme()).toBe(before)
        await expect.poll(() => bg(page.locator('#line-field').locator('xpath=ancestor::div[2]'))).toBe(GROUND)
      })

      test('when the page and a thorn both hold words, each keeps its own', async ({ baseURL }) => {
        await open(baseURL)
        await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [THORN_DRAFT, { thought: 'a made-up thorn left earlier', at: new Date().toISOString() }])
        await page.locator('#line-field').fill('made-up words for the page')
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        await box(page).click()
        await expect(thought(page)).toHaveValue('a made-up thorn left earlier')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        await box(page).click()
        await expect(page.locator('#line-field')).toHaveValue('made-up words for the page')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn left earlier')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
      })

      test('on Today it opens the write screen as a thorn, with the field’s words', async ({ baseURL }) => {
        await open(baseURL, '/today')
        const field = page.locator('#today-write-field')
        await field.scrollIntoViewIfNeeded()
        await field.fill('made-up words from today')
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await expect(page).toHaveURL(/\/line$/)
        await atStep(page, 1)
        await expect(thought(page)).toHaveValue('made-up words from today')
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
        // close keeps it, and Today's field is empty: the words are the thorn's now
        await page.getByRole('button', { name: '✕ close' }).click()
        await expect(page).toHaveURL(/\/today$/)
        await expect(page.locator('#today-write-field')).toHaveValue('')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('made-up words from today')
        expect(await waitingOps(page)).toEqual([])
      })

      test('the whole flow fits, by touch, and "done" keeps the thorn and its rose', async ({ baseURL }) => {
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought that is hard on its writer, long enough to wrap onto a second line.')
        await fits(page, 'step 1')
        await nextStep(page)
        await expect(page).toHaveURL(/\/thorn$/)
        await atStep(page, 2)
        await page.locator('[data-thorn-situation]').fill('a made-up afternoon')
        await page.getByRole('button', { name: 'braced' }).click()
        await page.getByRole('button', { name: 'overwhelmed' }).click()
        // each box is at least 24px wide and 44px tall to touch
        const boxes = await page.locator('#thorn-true-before [data-true-box]').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.width, r.height] }))
        expect(boxes.length).toBe(10)
        for (const [w, h] of boxes) { expect(w).toBeGreaterThanOrEqual(24); expect(h).toBeGreaterThanOrEqual(44) }
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '8')
        // tapping the last chosen box again clears it
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '0')
        await page.locator('#thorn-true-before [data-true-box="8"]').click()
        // every feeling can be touched: 44px tall with what is around it
        const feel = await page.getByRole('button', { name: 'braced' }).evaluate(el => { const r = el.getBoundingClientRect(); const a = getComputedStyle(el, '::after'); return r.height - parseFloat(a.top) - parseFloat(a.bottom) })
        expect(feel).toBeGreaterThanOrEqual(44)
        await fits(page, 'step 2')
        await nextStep(page)

        await atStep(page, 3)
        await page.getByLabel('what makes it feel true, line 1').fill('one made-up thing that happened')
        await page.getByLabel('what doesn’t fit it, line 1').fill('a made-up thing that does not fit')
        await page.getByLabel('what doesn’t fit it, line 1').press('Enter')
        await expect(page.getByLabel('what doesn’t fit it, line 2')).toBeFocused()
        await page.getByLabel('what doesn’t fit it, line 2').fill('and another one, long enough that it has to wrap onto a second line on a small phone')
        await fits(page, 'step 3')
        await page.locator('[data-thorn-ask]').click()
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('what would you tell a friend who said this?')
        await fits(page, 'step 3, asked another way')
        await nextStep(page)

        await atStep(page, 4)
        const rows = await page.locator('[data-habit]').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))
        expect(rows.length).toBe(7)
        for (const h of rows) expect(h).toBeGreaterThanOrEqual(44)
        await page.locator('[data-habit="worst"]').click()
        await page.locator('[data-habit="feels_true"]').click()
        await fits(page, 'step 4')
        await nextStep(page)

        await atStep(page, 5)
        await expect(page.locator('[data-thorn-rose]')).toHaveCount(0)
        await page.locator('[data-thorn-fairer]').fill('fairer made-up words, as long as they need to be to wrap round.')
        const rose = page.locator('[data-thorn-rose]')
        await expect(rose).toHaveAttribute('aria-checked', 'false')
        expect((await rose.boundingBox()).height).toBeGreaterThanOrEqual(44)
        // off: not red. on: the red, with ink words
        expect(await bg(rose)).not.toBe('rgb(255, 59, 20)')
        await rose.click()
        await expect(rose).toHaveAttribute('aria-checked', 'true')
        await expect.poll(() => bg(rose)).toBe('rgb(255, 59, 20)')
        expect(await rose.evaluate(el => getComputedStyle(el).color)).toBe(INK)
        await page.locator('#thorn-true-fairer [data-true-box="7"]').click()
        await expect(page.getByText('and the thorn, now? it was 8')).toBeVisible()
        await page.locator('#thorn-true-after [data-true-box="5"]').click()
        await fits(page, 'step 5')
        expect(await waitingOps(page)).toEqual([])
        await expect(page.locator('[data-thorn-next]')).toHaveText('done')
        await nextStep(page)

        // then the page it was opened from, with nothing said
        await expect(page).toHaveURL(/\/line$|\/today$/)
        await expect(flow(page)).toHaveCount(0)
        const ops = await waitingOps(page)
        expect(ops.map(o => o.kind)).toEqual(['journal.add', 'thorn.put'])
        expect(ops[0].anchor).toBe(true)
        expect(ops[1].rose).toBe(ops[0].id)
        expect(ops[1].looked).toBe(true)
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        expect(await stored(page, PAGE_DRAFT)).toBeNull()
      })

      test('leaving at every step, by close, back and a reload, and finding it as it was', async ({ baseURL }) => {
        await open(baseURL, '/today')
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('a made-up thought to leave and find')
        // a reload on the first step
        await page.reload()
        await atStep(page, 1)
        await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
        // back from the first step: Today, the thorn kept, the field empty
        await page.goBack()
        await expect(page).toHaveURL(/\/today$/)
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thought to leave and find')
        await expect(page.locator('#today-write-field')).toHaveValue('')
        // the box finds it again
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await expect(thought(page)).toHaveValue('a made-up thought to leave and find')

        const fill = {
          2: async () => { await page.locator('[data-thorn-situation]').fill('a made-up place'); await page.getByRole('button', { name: 'flat' }).click(); await page.locator('#thorn-true-before [data-true-box="6"]').click() },
          3: async () => { await page.getByLabel('what doesn’t fit it, line 1').fill('a made-up fact') },
          4: async () => { await page.locator('[data-habit="should"]').click() },
          5: async () => { await page.locator('[data-thorn-fairer]').fill('fairer made-up words'); await page.locator('[data-thorn-rose]').click() },
        }
        const is = {
          2: async () => { await expect(page.locator('[data-thorn-situation]')).toHaveValue('a made-up place'); await expect(page.getByRole('button', { name: 'flat' })).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuenow', '6') },
          3: async () => { await expect(page.getByLabel('what doesn’t fit it, line 1')).toHaveValue('a made-up fact') },
          4: async () => { await expect(page.locator('[data-habit="should"]')).toHaveAttribute('aria-checked', 'true') },
          5: async () => { await expect(page.locator('[data-thorn-fairer]')).toHaveValue('fairer made-up words'); await expect(page.locator('[data-thorn-rose]')).toHaveAttribute('aria-checked', 'true') },
        }
        for (const step of [2, 3, 4, 5]) {
          await nextStep(page)
          await atStep(page, step)
          await fill[step]()
          // a reload: the same step, as it was
          await page.reload()
          await atStep(page, step)
          await is[step]()
          // "close": back where it was opened from, with nothing kept as a thorn
          await page.getByRole('button', { name: 'close ✕' }).click()
          await expect(page).toHaveURL(/\/today$/)
          expect(await waitingOps(page)).toEqual([])
          expect((await stored(page, THORN_DRAFT))?.step).toBe(step)
          // found again from the box: its first step, then on to where it was
          await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
          await page.locator('[data-today-write] [data-thorn-box]').click()
          await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
          for (let n = 2; n <= step; n++) { await nextStep(page); await atStep(page, n); await is[n]() }
          // the phone's back leaves the steps for the first one, everything kept
          await page.goBack()
          await atStep(page, 1)
          await expect(thought(page)).toHaveValue('a made-up thought to leave and find')
          for (let n = 2; n <= step; n++) { await nextStep(page); await atStep(page, n); await is[n]() }
        }
        // the address never says anything about it
        expect(new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash).toBe('/thorn')
      })

      test('"keep it for later" ends there and says where it is once', async ({ baseURL }) => {
        await open(baseURL, '/today')
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('a made-up thought for later')
        await page.locator('[data-thorn-later]').click()
        await expect(page).toHaveURL(/\/today$/)
        await expect(page.getByRole('status').filter({ hasText: 'kept in threads, under thorns.' })).toBeVisible()
        expect((await waitingOps(page)).map(o => [o.kind, o.looked])).toEqual([['thorn.put', false]])
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        // the thought is nowhere on Today
        await expect(page.getByText('a made-up thought for later')).toHaveCount(0)
        // a second one says nothing
        await page.reload()
        await page.locator('[data-today-write] [data-thorn-box]').scrollIntoViewIfNeeded()
        await page.locator('[data-today-write] [data-thorn-box]').click()
        await thought(page).fill('another made-up thought for later')
        await page.locator('[data-thorn-later]').click()
        await expect(page).toHaveURL(/\/today$/)
        await page.waitForTimeout(400)
        await expect(page.getByText('kept in threads, under thorns.')).toHaveCount(0)
        expect((await waitingOps(page)).length).toBe(2)
      })

      test('"heavier than a thorn?" is at the bottom right of every step, and works with no signal', async ({ baseURL }) => {
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought')
        await page.context().setOffline(true)
        for (const step of [1, 2, 3, 4, 5]) {
          if (step > 1) { await nextStep(page); await atStep(page, step) }
          const link = page.locator('[data-thorn-heavier]')
          await expect(link).toHaveText('heavier than a thorn?')
          const r = await link.boundingBox()
          expect(Math.abs(r.x + r.width - (width - 22))).toBeLessThanOrEqual(1)
          expect(r.height).toBeGreaterThanOrEqual(44)
          await link.click()
          await expect(page.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeVisible()
          expect(await page.locator('[data-heavier-way]').evaluateAll(els => els.map(a => a.getAttribute('href')))).toEqual(['tel:988', 'sms:988', 'sms:'])
          for (const h of await page.locator('[data-heavier-way]').evaluateAll(els => els.map(a => a.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44)
          await fits(page, `heavier, from step ${step}`)
          await page.getByRole('button', { name: 'back to my page' }).click()
          await atStep(page, step)
        }
        await page.context().setOffline(false)
      })

      test('a thought that should not be picked apart: the way out comes first, and nothing is kept about it', async ({ baseURL }) => {
        await open(baseURL)
        const sent = []
        page.on('request', req => { if (req.method() !== 'GET' && req.method() !== 'OPTIONS') sent.push(req.method()) })
        await box(page).click()
        await thought(page).fill('Some days I want to DIE, and nobody knows.')
        await nextStep(page)
        await expect(page.getByRole('heading', { name: 'this might need a person, not a page.' })).toBeVisible()
        const buttons = await flow(page).locator('button').evaluateAll(els => els.map(b => b.textContent.trim()))
        expect(buttons.slice(-2)).toEqual(['keep it and stop', 'keep going'])
        await fits(page, 'the way out, asked')
        // on the device: the thought in its draft, and not one thing more
        const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => /thorn/i.test(k)))
        expect(keys).toEqual([THORN_DRAFT])
        expect(Object.keys(await stored(page, THORN_DRAFT)).sort()).toEqual(['at', 'thought'])
        expect(await page.evaluate(() => sessionStorage.length)).toBe(0)
        expect(await page.evaluate(() => JSON.stringify(history.state))).not.toMatch(/heav|ask/i)
        await page.getByRole('button', { name: 'keep going' }).click()
        await expect(page).toHaveURL(/\/thorn$/)
        await atStep(page, 2)
        expect(await page.evaluate(() => JSON.stringify(history.state))).not.toMatch(/heav|ask/i)
        expect(sent).toEqual([])
      })

      test('with a keyboard only', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL)
        await box(page).focus()
        await page.keyboard.press('Enter')
        await expect(thought(page)).toBeFocused()
        await page.keyboard.type('a made-up thought typed')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 2)
        // the question is where the focus is, then the field, the feelings, the slider
        await expect(page.getByRole('heading', { name: 'what was going on?' })).toBeFocused()
        const tabTo = async loc => { for (let i = 0; i < 40; i++) { if (await loc.evaluate(el => el === document.activeElement)) return; await page.keyboard.press(engineName === 'webkit' ? 'Alt+Tab' : 'Tab') } throw new Error('never reached by tab') }
        await tabTo(page.locator('[data-thorn-situation]'))
        await page.keyboard.type('a made-up place')
        await tabTo(page.getByRole('button', { name: 'restless' }))
        await page.keyboard.press('Space')
        await expect(page.getByRole('button', { name: 'restless' })).toHaveAttribute('aria-pressed', 'true')
        await tabTo(page.locator('#thorn-true-before'))
        for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight')
        await expect(page.locator('#thorn-true-before')).toHaveAttribute('aria-valuetext', '7 of 10')
        // the focus can be seen
        const ring = await page.locator('#thorn-true-before').evaluate(el => getComputedStyle(el).outlineStyle)
        expect(ring).toBe('solid')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 3)
        await tabTo(page.getByLabel('what makes it feel true, line 1'))
        await page.keyboard.type('one made-up fact')
        await page.keyboard.press('Enter')
        await expect(page.getByLabel('what makes it feel true, line 2')).toBeFocused()
        await page.keyboard.press('Backspace')
        await expect(page.getByLabel('what makes it feel true, line 1')).toBeFocused()
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 4)
        await tabTo(page.locator('[data-habit="all_on_me"]'))
        await page.keyboard.press('Space')
        await expect(page.locator('[data-habit="all_on_me"]')).toHaveAttribute('aria-checked', 'true')
        await page.keyboard.press('ControlOrMeta+Enter')
        await atStep(page, 5)
        await tabTo(page.locator('[data-thorn-fairer]'))
        await page.keyboard.type('fairer made-up words')
        await tabTo(page.locator('[data-thorn-rose]'))
        await page.keyboard.press('Space')
        await expect(page.locator('[data-thorn-rose]')).toHaveAttribute('aria-checked', 'true')
        // Escape leaves, with everything kept
        await page.keyboard.press('Escape')
        await expect(flow(page)).toHaveCount(0)
        const d = await stored(page, THORN_DRAFT)
        expect([d.step, d.true_before, d.habits, d.rose, d.feelings]).toEqual([5, 7, ['all_on_me'], true, ['restless']])
      })

      test('a screen reader’s names, and words that can be read on ink', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL)
        await box(page).click()
        await thought(page).fill('a made-up thought')
        await expect(page.getByRole('textbox', { name: 'what’s the thought?' })).toBeVisible()
        await expect(page.getByRole('button', { name: 'thorn', pressed: true })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('list', { name: 'step 2 of 5' })).toBeVisible()
        await expect(page.getByRole('textbox', { name: 'what was going on?' })).toBeVisible()
        await expect(page.getByRole('group', { name: 'how did it feel?' })).toBeVisible()
        await expect(page.getByRole('slider', { name: 'how true does it feel right now?' })).toHaveAttribute('aria-valuetext', 'not chosen')
        await nextStep(page)
        await expect(page.getByRole('button', { name: 'back to step 2: what was going on?' })).toBeVisible()
        await expect(page.getByRole('heading', { name: 'what makes it feel true' })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('checkbox', { name: 'expecting the worst the bad ending feels like the only one' })).toBeVisible()
        await nextStep(page)
        await expect(page.getByRole('textbox', { name: 'what’s a fairer way to say it?' })).toBeVisible()
        await page.locator('[data-thorn-fairer]').fill('fairer made-up words')
        await expect(page.getByRole('switch', { name: 'keep it as a rose to read again each day' })).toBeVisible()
        // every word on the ink: at least 4.5 to 1 against what is under it
        const low = await page.evaluate(() => {
          const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
          const rgb = s => (s.match(/[\d.]+/g) || []).map(Number)
          const under = el => { for (let p = el; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.99)) return c } return [255, 255, 255] }
          const out = []
          for (const el of document.querySelector('[data-thorn-flow]').querySelectorAll('*')) {
            if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue
            const cs = getComputedStyle(el)
            const back = under(el)
            let fore = rgb(cs.color).slice(0, 3)
            // (opacity fades the words towards what is under them)
            let o = 1
            for (let p = el; p; p = p.parentElement) o *= parseFloat(getComputedStyle(p).opacity)
            fore = fore.map((v, i) => v * o + back[i] * (1 - o))
            const [a, b] = [lum(fore), lum(back)]
            const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
            if (ratio < 4.5) out.push(`${el.tagName.toLowerCase()} ${ratio.toFixed(2)}`)
          }
          return out
        })
        expect(low).toEqual([])
      })

      test('the page’s draft, an addition’s and the thorn’s never mix', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL, '/today')
        // an addition under a line
        const row = page.locator('[data-line-id]').first()
        const lineId = await row.getAttribute('data-line-id')
        await row.scrollIntoViewIfNeeded()
        const more = row.getByRole('button', { name: /^more/ })
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
        await row.getByRole('button', { name: /add to this/ }).click()
        await page.locator('#line-field').fill('made-up words added to a line')
        await expect.poll(async () => (await stored(page, `${PAGE_DRAFT}.adds.${lineId}`))?.text).toBe('made-up words added to a line')
        await page.getByRole('button', { name: '✕ close' }).click()
        // a thorn, begun from an empty page
        await go(page, '/line')
        await box(page).click()
        await thought(page).fill('a made-up thorn')
        await page.getByRole('button', { name: '✕ close' }).click()
        // the page's own words
        await go(page, '/line')
        await page.locator('#line-field').fill('made-up words for the page')
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        // three places, three sets of words
        expect((await stored(page, `${PAGE_DRAFT}.adds.${lineId}`))?.text).toBe('made-up words added to a line')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words for the page')
        const all = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /Draft/.test(k)).map(([, v]) => v).join('\n'))
        for (const words of ['made-up words added to a line', 'a made-up thorn', 'made-up words for the page']) expect(all.split(words).length - 1, 'each is in one place only').toBe(1)
      })
    })
  }
}

/* ── 52c: where they live ─────────────────────────────────────────────────
   Made-up thorns on the made-up server. One of them names the sample's rose
   (b-anchor) as the rose its fairer words were kept as. */

const NONE = { situation: null, feelings: [], true_before: null, facts_for: [], facts_other: [], habits: [], fairer: null, fairer_true: null, true_after: null, need_id: null, custom: null, rose_id: null, belief_id: null, looked_at: null }
// a thorn written d days ago at hour h
const trow = (id, d, h, more = {}) => ({ ...NONE, id, user_id: UID, date_key: ago(d), slot: h < 5 || h >= 22 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening', thought: `made-up thought ${id}`, created_at: at(h, 10, ago(d)), updated_at: at(h, 10, ago(d)), ...more })
const T_ROSE = '00000000-0000-4000-8000-0000000000a1'
const T_LATER = '00000000-0000-4000-8000-0000000000a2'
const T_OLD = '00000000-0000-4000-8000-0000000000a3'
const THORNS = [
  trow(T_ROSE, 1, 23, { situation: 'a made-up place', feelings: ['small'], true_before: 8, facts_for: [{ id: 'f1', text: 'a made-up fact for' }], facts_other: [{ id: 'o1', text: 'a made-up fact against' }], habits: ['worst', 'mind_reading'], fairer: 'made-up fairer words', fairer_true: 7, true_after: 5, rose_id: 'b-anchor', looked_at: at(23, 30, ago(1)) }),
  trow(T_LATER, 0, 8),
  trow(T_OLD, 12, 19, { true_before: 9, true_after: 6, habits: ['should'], looked_at: at(19, 40, ago(12)) }),
]
const WITH = { ...ON, thorns: THORNS }

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    test.describe(`where thorns live (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path, more = WITH) => {
        page = await samplePage(browser, baseURL, { width, height, more })
        await go(page, path)
        return page
      }

      test('Threads has one more row after "most active", only once there is one', async ({ baseURL }) => {
        await open(baseURL, '/threads', ON)
        await expect(page.locator('[data-looking]')).toBeVisible()
        await expect(page.locator('[data-part="thorns"]')).toHaveCount(0)
        await page.context().close()

        await open(baseURL, '/threads')
        const row = page.locator('[data-part="thorns"]')
        await expect(row).toBeVisible()
        expect(await page.locator('[data-looking] > [data-part]').evaluateAll(els => els.map(el => el.dataset.part))).toEqual(['day', 'tag', 'active', 'thorns'])
        await expect(row).toHaveText(/^thorns\s*3 →$/)
        // as tall and as wide as the rows above it
        const [mine, above] = await Promise.all([row.boundingBox(), page.locator('[data-part="active"]').boundingBox()])
        expect(mine.height).toBe(above.height)
        expect(mine.width).toBe(above.width)
        await fits(page, 'threads')
        // it is a page, not a list in place
        await row.locator('a').click()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(page.locator('[data-thorns-page]')).toBeVisible()
        await page.getByRole('link', { name: '← threads' }).click()
        await expect(page).toHaveURL(/\/threads$/)
      })

      test('the page: how many, newest first, each with its day, habits and answers', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns')
        await expect(page.locator('[data-thorns-count]')).toHaveText('3, only here. never on today.')
        const items = page.locator('[data-thorn]')
        await expect(items).toHaveCount(3)
        expect(await items.evaluateAll(els => els.map(el => el.dataset.thorn))).toEqual([T_LATER, T_ROSE, T_OLD])
        await expect(items.nth(0)).toContainText('this morning')
        await expect(items.nth(0)).toContainText('not looked at yet')
        await expect(items.nth(0).locator('[data-thorn-look]')).toHaveText('look at it →')
        await expect(items.nth(1)).toContainText('last night')
        await expect(items.nth(1).locator('[data-thorn-change]')).toHaveText('8 → 5')
        await expect(items.nth(1)).toContainText('expecting the worst · mind reading')
        await expect(items.nth(1).locator('[data-thorn-look]')).toHaveCount(0)
        await expect(items.nth(2)).toContainText('dec 17 · evening')
        await expect(items.nth(2).locator('[data-thorn-change]')).toHaveText('9 → 6')
        await expect(page.locator('[data-thorns-page] [data-thorn-mark]')).toBeVisible()
        await fits(page, 'thorns')
        // what can be tapped is tall enough to tap
        for (const el of await page.locator('[data-thorn-look], [data-thorns-page] a').all()) expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(24)
        expect((await page.locator('[data-thorn-look]').boundingBox()).height).toBeGreaterThanOrEqual(44)
      })

      test('one opened is in ink, everything in the order of the steps, and "← thorns" goes back', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns')
        await page.locator(`[data-thorn="${T_ROSE}"] [data-thorn-open]`).click()
        await expect(page).toHaveURL(new RegExp(`/threads/thorns/${T_ROSE}$`))
        const one = page.locator('[data-thorn-opened]')
        await expect(one).toBeVisible()
        await expect.poll(() => bg(one)).toBe(INK)
        const text = await one.innerText()
        let from = -1
        for (const part of [`made-up thought ${T_ROSE}`, 'a made-up place', 'small', '8 OF 10', 'a made-up fact for', 'a made-up fact against', 'expecting the worst', 'mind reading', 'made-up fairer words', '7 OF 10', '5 OF 10']) {
          const i = text.toLowerCase().indexOf(part.toLowerCase(), from + 1)
          expect(i, `in order: ${part.replace(/made-up.*/, 'words')}`).toBeGreaterThan(from)
          from = i
        }
        // the app's bar is not under it, and there is no way to another thorn
        await expect(page.getByRole('link', { name: 'today', exact: true })).toHaveCount(0)
        await fits(page, 'a thorn')
        for (const sel of ['[data-thorn-back]', '[data-thorn-edit]', '[data-thorn-delete]', '[data-thorn-again]']) expect((await page.locator(sel).boundingBox()).height, sel).toBeGreaterThanOrEqual(44)
        // the address holds its id and nothing of it
        expect(decodeURIComponent(page.url())).not.toContain('made-up')
        await page.locator('[data-thorn-back]').click()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(page.locator('[data-thorn]')).toHaveCount(3)
      })

      test('"look at it again" is the steps from the second, keeps the first answer and replaces the last', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL, `/threads/thorns/${T_ROSE}`)
        await page.locator('[data-thorn-again]').click()
        await atStep(page, 2)
        await expect(flow(page)).toHaveAttribute('data-thorn-mode', 'again')
        // filled in, and the first answer cannot be changed
        await expect(page.locator('[data-thorn-situation]')).toHaveValue('a made-up place')
        const first = page.locator('#thorn-true-before')
        await expect(first).toHaveAttribute('aria-valuetext', '8 of 10')
        await expect(first).toHaveAttribute('aria-readonly', 'true')
        await first.focus()
        await page.keyboard.press('ArrowLeft')
        await expect(first).toHaveAttribute('aria-valuetext', '8 of 10')
        await nextStep(page); await atStep(page, 3)
        await nextStep(page); await atStep(page, 4)
        await nextStep(page); await atStep(page, 5)
        // it already has a rose: another is not offered
        await expect(page.locator('[data-thorn-rose]')).toHaveCount(0)
        const last = page.locator('#thorn-true-after')
        await last.focus()
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
        await expect(last).toHaveAttribute('aria-valuetext', '2 of 10')
        await nextStep(page)
        // back on the thorn, with the new answer
        await expect(page.locator('[data-thorn-opened]')).toBeVisible()
        await expect(page.locator('#thorn-open-after')).toHaveAttribute('aria-valuetext', '2 of 10')
        await expect(page.locator('#thorn-open-before')).toHaveAttribute('aria-valuetext', '8 of 10')
        const ops = (await stored(page, OUTBOX)) || []
        expect(ops.map(o => o.kind)).toEqual(['thorn.put'])
        expect([ops[0].id, ops[0].row.true_before, ops[0].row.true_after, ops[0].row.rose_id]).toEqual([T_ROSE, 8, 2, 'b-anchor'])
        // and its own draft is gone
        expect(await page.evaluate(() => Object.keys(localStorage).filter(k => /thornDraft/.test(k)))).toEqual([])
      })

      test('one kept for later is looked at from the second step, and "edit" changes its words', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL, '/threads/thorns')
        await page.locator(`[data-thorn="${T_LATER}"] [data-thorn-look]`).click()
        await atStep(page, 2)
        await expect(page).toHaveURL(/\/thorn$/)
        const first = page.locator('#thorn-true-before')
        await first.focus()
        for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
        await nextStep(page); await nextStep(page); await nextStep(page)
        await atStep(page, 5)
        await nextStep(page)
        await expect(page.locator('[data-thorns-page]')).toBeVisible()
        await expect(page.locator(`[data-thorn="${T_LATER}"]`)).not.toContainText('not looked at yet')
        let ops = await waitingOps(page)
        expect(ops).toEqual([{ kind: 'thorn.put', id: T_LATER, looked: true, rose: null, anchor: false }])

        await page.locator(`[data-thorn="${T_LATER}"] [data-thorn-open]`).click()
        await page.locator('[data-thorn-edit]').click()
        await atStep(page, 1)
        await expect(flow(page)).toHaveAttribute('data-thorn-mode', 'edit')
        await page.locator('[data-thorn-thought]').fill('made-up words, changed')
        for (let i = 0; i < 4; i++) await nextStep(page)
        await atStep(page, 5)
        await expect(page.locator('[data-thorn-next]')).toHaveText(/save/)
        await nextStep(page)
        await expect(page.locator('[data-thorn-opened] [data-thorn-words]')).toHaveText('made-up words, changed')
        ops = await waitingOps(page)
        expect(ops.map(o => [o.kind, o.id, o.looked])).toEqual([['thorn.put', T_LATER, true]])
      })

      test('deleting asks first, and leaves its rose where it is', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        await open(baseURL, '/threads/thorns')
        await page.locator(`[data-thorn="${T_ROSE}"] [data-thorn-open]`).click()
        await page.locator('[data-thorn-delete]').click()
        await expect(page.locator('[data-thorn-ask]')).toContainText('delete this thorn? its rose stays where it is.')
        await page.getByRole('button', { name: 'keep it' }).click()
        await expect(page.locator('[data-thorn-ask]')).toHaveCount(0)
        expect(await waitingOps(page)).toEqual([])
        await page.locator('[data-thorn-delete]').click()
        await page.locator('[data-thorn-delete-yes]').click()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(page.locator('[data-thorn]')).toHaveCount(2)
        await expect(page.locator('[data-thorns-count]')).toHaveText('2, only here. never on today.')
        // one thing waits to be sent, and it is not about the rose
        expect((await waitingOps(page)).map(o => [o.kind, o.id])).toEqual([['thorn.remove', T_ROSE]])
        // the rose is still on Today, and says nothing of a thorn now
        await go(page, '/today')
        const t = page.locator('[data-wall-id="b-anchor"] button')
        await t.first().scrollIntoViewIfNeeded()
        await t.first().click()
        await expect(page.locator('[data-rose-open-foot]')).toBeVisible()
        await expect(page.locator('[data-grew-from]')).toHaveCount(0)
      })

      test('its rose says where it grew from, in the card’s own colour, only where thorns are on', async ({ baseURL }) => {
        await open(baseURL, '/today')
        const t = page.locator('[data-wall-id="b-anchor"] button')
        await t.first().scrollIntoViewIfNeeded()
        await t.first().click()
        const foot = page.locator('[data-rose-open-foot]')
        await expect(foot).toBeVisible()
        const grew = foot.locator('[data-grew-from]')
        await expect(grew).toHaveText('grew from a thorn, dec 28 · see it →')
        // in the colour of the foot's other words; nothing here is red
        const colours = await foot.evaluate(el => [...el.querySelectorAll('span, a')].map(x => getComputedStyle(x).color))
        expect(new Set(colours).size).toBe(1)
        expect(await foot.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgb(255, 56, 20)')
        await fits(page, 'the rose')
        // nothing of the thorn's words is on the card
        expect(await page.locator('[data-open-card]').innerText()).not.toContain('made-up thought')
        await grew.locator('[data-see-thorn]').click()
        await expect(page).toHaveURL(new RegExp(`/threads/thorns/${T_ROSE}$`))
        await expect(page.locator('[data-thorn-opened]')).toBeVisible()
        await page.context().close()

        // the same server, an account without thorns: nothing, and nothing asked
        page = await samplePage(browser, baseURL, { width, height, more: { thorns: THORNS } })
        const asked = []
        page.on('request', req => { if (NEW_TABLES.test(req.url())) asked.push(1) })
        await go(page, '/today')
        const off = page.locator('[data-wall-id="b-anchor"] button')
        await off.first().scrollIntoViewIfNeeded()
        await off.first().click()
        await expect(page.locator('[data-rose-open-foot]')).toBeVisible()
        await expect(page.locator('[data-grew-from]')).toHaveCount(0)
        expect(asked.length).toBe(0)
      })

      test('an account without thorns that follows a thorn’s address is taken to Threads', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        page = await samplePage(browser, baseURL, { width, height, more: { thorns: THORNS } })
        const asked = []
        page.on('request', req => { if (NEW_TABLES.test(req.url())) asked.push(1) })
        for (const path of ['/threads/thorns', `/threads/thorns/${T_ROSE}`, '/thorn']) {
          await go(page, path)
          await expect(page).toHaveURL(/\/(threads|today)$/)
          await expect(page.locator('[data-thorns-page], [data-thorn-opened], [data-thorn-flow]')).toHaveCount(0)
        }
        await go(page, '/threads')
        await expect(page.locator('[data-looking]')).toBeVisible()
        await expect(page.locator('[data-part="thorns"]')).toHaveCount(0)
        expect(asked.length).toBe(0)
      })
    })
  }
}

/* A thorn is never shown anywhere but in thorns. One word nobody else uses
   is planted in everything a thorn holds, on the server and in a draft on
   the phone, and then looked for on every screen there is: in what is
   drawn, in the address, in the console, and in anything sent anywhere
   (which is where an error report would go). */
const WORD = 'zxqvthornword'
const PLANTED = [
  trow('00000000-0000-4000-8000-0000000000b1', 0, 9, { thought: `${WORD} thought`, situation: `${WORD} place`, feelings: ['small'], true_before: 8, facts_for: [{ id: 'f1', text: `${WORD} for` }], facts_other: [{ id: 'o1', text: `${WORD} against` }], habits: ['worst'], fairer: `${WORD} fairer`, fairer_true: 6, true_after: 4, looked_at: at(9, 30) }),
  trow('00000000-0000-4000-8000-0000000000b2', 3, 23, { thought: `${WORD} another` }),
]
const PLANT = { ...ON, thorns: PLANTED, beliefs: [{ id: '00000000-0000-4000-8000-0000000000c1', user_id: UID, words: `${WORD} belief`, noticed: [{ id: 'n1', text: `${WORD} noticed`, date_key: ago(1) }], created_at: at(9, 40), updated_at: at(9, 40) }] }

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`a thorn is nowhere but in thorns (${engineName})`, () => {
    let browser
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })
    // one page, watched: what it logs and what it sends
    const watched = async baseURL => {
      const page = await samplePage(browser, baseURL, { more: PLANT })
      const seen = { console: 0, sent: 0 }
      page.on('console', m => { if (m.text().includes(WORD)) seen.console += 1 })
      page.on('pageerror', e => { if (String(e?.message).includes(WORD)) seen.console += 1 })
      page.on('request', req => {
        // (reading thorns back from their own tables is the one place the word may travel)
        if (NEW_TABLES.test(req.url()) && req.method() === 'GET') return
        if (decodeURIComponent(req.url()).includes(WORD) || (req.postData() || '').includes(WORD)) seen.sent += 1
      })
      // a thorn half written waits on the phone too
      await page.addInitScript(([k, w]) => { try { localStorage.setItem(k, JSON.stringify({ thought: `${w} draft`, situation: `${w} draft place`, at: new Date().toISOString() })) } catch { /* not yet */ } }, [THORN_DRAFT, WORD])
      return { page, seen }
    }
    const nowhere = async (page, seen, scene) => {
      const drawn = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('input, textarea')].map(el => el.value + ' ' + (el.placeholder || '')).join(' ') + ' ' + [...document.querySelectorAll('[aria-label], [title], [alt]')].map(el => `${el.getAttribute('aria-label') || ''} ${el.getAttribute('title') || ''} ${el.getAttribute('alt') || ''}`).join(' ') + ' ' + document.title)
      expect(drawn.includes(WORD), `${scene}: on the screen`).toBe(false)
      expect(decodeURIComponent(page.url()).includes(WORD), `${scene}: in the address`).toBe(false)
      expect(seen.console, `${scene}: in the console`).toBe(0)
      expect(seen.sent, `${scene}: sent somewhere`).toBe(0)
    }

    for (let part = 0; part < PARTS; part++) {
      test(`every screen, part ${part + 1} of ${PARTS}`, async ({ baseURL }) => {
        let n = 0
        for (const [scene, to] of SCENES.filter((_, i) => i % PARTS === part)) {
          const { page, seen } = await watched(baseURL)
          await to(page)
          await nowhere(page, seen, scene)
          n += 1
          await page.context().close()
        }
        expect(n).toBeGreaterThan(0)
      })
    }

    test('searching for it finds nothing, and Threads only counts them', async ({ baseURL }) => {
      const { page, seen } = await watched(baseURL)
      await go(page, '/threads')
      await expect(page.locator('[data-part="thorns"]')).toHaveText(/^thorns\s*2 →$/)
      await nowhere(page, seen, 'threads')
      // every way of looking, opened
      for (const part of ['day', 'tag', 'active']) {
        await page.locator(`[data-part="${part}"] button`).first().click()
        await expect(page.locator(`#threads-${part}`)).toBeVisible()
        await nowhere(page, seen, `threads, ${part}`)
        await page.locator(`[data-part="${part}"] button`).first().click()
      }
      const find = page.locator('[data-find] input')
      await find.fill(WORD)
      await expect(page.locator('[data-find-none]')).toBeVisible()
      await expect(page.locator('[data-find-results]')).toHaveCount(0)
      expect(decodeURIComponent(page.url()).includes(WORD)).toBe(false)
      expect(seen.console + seen.sent).toBe(0)
      await page.context().close()
    })

    test('it is in thorns, where it belongs, and still not in the address or the console', async ({ baseURL }) => {
      const { page, seen } = await watched(baseURL)
      await go(page, '/threads/thorns')
      await expect(page.locator('[data-thorn]')).toHaveCount(2)
      expect((await page.locator('[data-thorns-page]').innerText()).includes(WORD)).toBe(true)
      await page.locator('[data-thorn-open]').first().click()
      await expect(page.locator('[data-thorn-opened]')).toBeVisible()
      expect((await page.locator('[data-thorn-opened]').innerText()).includes(WORD)).toBe(true)
      expect(decodeURIComponent(page.url()).includes(WORD)).toBe(false)
      expect(await page.title()).not.toContain(WORD)
      expect(seen.console).toBe(0)
      expect(seen.sent).toBe(0)
      await page.context().close()
    })
  })
}

/* ── 52d: what keeps coming up, and a belief ──────────────────────────────
   Counts of what was marked, and the person's own words for what some of
   their thorns have in common. */

const tid = n => `00000000-0000-4000-8000-${String(5000 + n).padStart(12, '0')}`
// n thorns, one a day, the newest first
const many = (n, each = () => ({})) => Array.from({ length: n }, (_, i) => trow(tid(i), i + 1, 23, each(i)))
const B_ONE = '00000000-0000-4000-8000-0000000000d1'
const belief = (id, words, more = {}) => ({ id, user_id: UID, words, noticed: [], created_at: at(9, 0, ago(2)), updated_at: at(9, 0, ago(2)), ...more })

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[393, 852], [320, 568]]) {
    test.describe(`what keeps coming up (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path, thorns, beliefs = []) => {
        page = await samplePage(browser, baseURL, { width, height, more: { ...ON, thorns, beliefs } })
        await go(page, path)
        return page
      }

      test('it is offered from the fifth thorn, not the fourth', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns', many(4, () => ({ habits: ['worst'] })))
        await expect(page.locator('[data-thorn]')).toHaveCount(4)
        await expect(page.locator('[data-patterns-link]')).toHaveCount(0)
        // and its address goes back to the page
        await go(page, '/threads/thorns/patterns')
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await page.context().close()

        await open(baseURL, '/threads/thorns', many(5, () => ({ habits: ['worst'] })))
        const link = page.locator('[data-patterns-link]')
        await expect(link).toHaveText('what keeps coming up →')
        expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44)
        await fits(page, 'thorns')
        await link.click()
        await expect(page).toHaveURL(/\/threads\/thorns\/patterns$/)
        await expect(page.locator('[data-patterns-from]')).toHaveText(/^from 5 thorns since [a-z]+ \d+$/)
        await page.getByRole('link', { name: '← thorns' }).click()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
      })

      test('three parts, each only when it has something to say, and the closing line', async ({ baseURL }) => {
        // 8 of 12 at night, "small" in 7, 9 looked at twice of which 7 felt less true
        const list = many(12, i => ({
          slot: i < 8 ? 'night' : 'morning',
          feelings: i < 7 ? ['small'] : ['flat'].slice(0, i % 2),
          habits: [...(i < 6 ? ['worst'] : []), ...(i < 5 ? ['mind_reading'] : []), ...(i >= 9 ? ['should'] : [])],
          ...(i < 9 ? { true_before: 8, true_after: i < 7 ? 4 : 8, looked_at: at(23, 50, ago(i + 1)) } : {}),
        }))
        await open(baseURL, '/threads/thorns/patterns', list)
        const rows = page.locator('[data-habit-count]')
        expect(await rows.evaluateAll(els => els.map(el => [el.dataset.habitCount, el.querySelectorAll('span > span').length, el.getAttribute('aria-label')]))).toEqual([
          ['worst', 6, 'expecting the worst, 6'], ['mind_reading', 5, 'mind reading, 5'], ['should', 3, 'should, 3'],
        ])
        await expect(page.locator('[data-patterns-when] p')).toHaveText('8 of 12 came at night. you felt small in 7 of them.')
        await expect(page.locator('[data-patterns-after] p')).toHaveText('you looked at 9. 7 felt less true to you after.')
        await expect(page.locator('[data-patterns-end]')).toHaveText('a pattern, not a cause.')
        // the closing line is the last thing on the page
        expect(await page.locator('[data-patterns-page]').evaluate(el => el.innerText.trim().toLowerCase().endsWith('a pattern, not a cause.'))).toBe(true)
        await fits(page, 'patterns')
        const text = (await page.locator('[data-patterns-page]').innerText()).toLowerCase()
        for (const word of ['because', 'try ', 'should you', 'well done', 'better', 'worse', 'improv', 'progress', 'therapy', 'cbt', 'symptom', 'disorder', 'distortion']) expect(text, word).not.toContain(word)
      })

      test('ties and too few say nothing; the feeling alone says of how many; nothing moved says so', async ({ baseURL }) => {
        // parts of the day tie; "flat" in 3 of 6; three looked at twice, none moved; no habit marked
        const list = many(6, i => ({ slot: ['morning', 'night', 'evening'][i % 3], feelings: i < 3 ? ['flat'] : [], ...(i < 3 ? { true_before: 6, true_after: 6, looked_at: at(23, 50, ago(i + 1)) } : { true_before: 5 }) }))
        await open(baseURL, '/threads/thorns/patterns', list)
        await expect(page.locator('[data-patterns-end]')).toBeVisible()
        await expect(page.locator('[data-patterns-habits]')).toHaveCount(0)
        await expect(page.locator('[data-patterns-when] p')).toHaveText('you felt flat in 3 of 6.')
        await expect(page.locator('[data-patterns-after] p')).toHaveText('you looked at 3. they felt as true as before.')
        await page.context().close()

        // more felt truer than less
        await open(baseURL, '/threads/thorns/patterns', many(5, i => ({ slot: ['morning', 'night', 'evening'][i % 3], true_before: 4, true_after: i < 3 ? 7 : 2, looked_at: at(23, 50, ago(i + 1)) })))
        await expect(page.locator('[data-patterns-after] p')).toHaveText('you looked at 5. 3 felt truer.')
        await expect(page.locator('[data-patterns-when]')).toHaveCount(0)
        await page.context().close()

        // only two answered twice, two feelings tie: neither part is there
        await open(baseURL, '/threads/thorns/patterns', many(5, i => ({ slot: null, feelings: i < 2 ? ['flat'] : i < 4 ? ['small'] : [], ...(i < 2 ? { true_before: 8, true_after: 3 } : {}) })))
        await expect(page.locator('[data-patterns-end]')).toBeVisible()
        for (const part of ['habits', 'when', 'after']) await expect(page.locator(`[data-patterns-${part}]`)).toHaveCount(0)
      })

      test('forty thorns: a block for each time, and it still fits', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns/patterns', many(40, i => ({ habits: i % 4 ? ['worst', 'feels_true'] : ['worst'] })))
        await expect(page.locator('[data-patterns-from]')).toHaveText(/^from 40 thorns since /)
        expect(await page.locator('[data-habit-count]').evaluateAll(els => els.map(el => [el.dataset.habitCount, el.querySelectorAll('span > span').length]))).toEqual([['worst', 40], ['feels_true', 30]])
        await fits(page, 'patterns, 40')
        // every block is inside the page
        const out = await page.locator('[data-habit-count] span > span').evaluateAll(els => els.filter(el => { const r = el.getBoundingClientRect(); return r.right > document.documentElement.clientWidth || r.width < 4 }).length)
        expect(out).toBe(0)
      })

      test('a belief is made of two or more thorns and the person’s own words', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns', many(3, i => ({ facts_other: [{ id: `o${i}`, text: `made-up against ${i}` }], facts_for: [{ id: `f${i}`, text: `made-up for ${i}` }] })))
        await page.locator('[data-common-open]').click()
        const keep = page.locator('[data-common-keep]')
        await expect(keep).toBeDisabled()
        await expect(page.locator('[data-common] [aria-checked="true"]')).toHaveCount(0)
        await expect(page.locator('[data-common-words]')).toHaveValue('')
        await fits(page, 'choosing')
        for (const el of await page.locator('[data-common] [role="checkbox"]').all()) expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(44)
        await page.locator(`[data-common-thorn="${tid(0)}"] [role="checkbox"]`).click()
        await page.locator('[data-common-words]').fill('made-up words for what they share')
        await expect(keep).toBeDisabled()
        await page.locator(`[data-common-thorn="${tid(2)}"] [role="checkbox"]`).click()
        await expect(keep).toBeEnabled()
        await keep.click()

        // its page
        await expect(page).toHaveURL(/\/threads\/thorns\/belief\/[0-9a-f-]+$/)
        expect(decodeURIComponent(page.url())).not.toContain('made-up')
        await expect(page.locator('[data-belief-words]')).toHaveText('made-up words for what they share')
        await expect(page.locator('[data-belief-under]')).toHaveText('under 2 thorns →')
        // every line that does not fit, newest first, each with its day; nothing of what makes it feel true
        expect(await page.locator('[data-belief-lines] > li').evaluateAll(els => els.map(el => el.firstElementChild.textContent))).toEqual(['made-up against 0', 'made-up against 2'])
        await expect(page.locator('[data-belief-lines] > li').first()).toContainText('dec 28')
        expect(await page.locator('[data-belief-page]').innerText()).not.toContain('made-up for')
        await fits(page, 'a belief')
        // the belief is sent before the thorns that name it
        let ops = (await stored(page, OUTBOX)) || []
        expect(ops.map(o => o.kind)).toEqual(['belief.put', 'thorn.put', 'thorn.put'])
        expect(new Set(ops.slice(1).map(o => o.row.belief_id))).toEqual(new Set([ops[0].id]))

        // one more line, when it is noticed: kept on the belief
        await page.locator('[data-belief-add]').click()
        await page.locator('[data-belief-line]').fill('made-up line noticed later')
        await page.keyboard.press('Enter')
        await expect(page.locator('[data-belief-lines] > li')).toHaveCount(3)
        await expect(page.locator('[data-belief-lines] > li').first()).toContainText('made-up line noticed later')
        ops = (await stored(page, OUTBOX)) || []
        expect(ops.filter(o => o.kind === 'belief.put').length).toBe(1)
        expect(ops.find(o => o.kind === 'belief.put').row.noticed.length).toBe(1)

        // a thorn taken out: "1 thorn"
        await page.locator('[data-belief-under]').click()
        await page.locator(`[data-belief-thorn="${tid(2)}"] [role="checkbox"]`).click()
        await expect(page.locator('[data-belief-under]')).toHaveText('under 1 thorn ✕')
        await expect(page.getByText('everything you wrote against that one, in one place.')).toBeVisible()

        // it is on the thorns page, and deleting it deletes no thorn
        await page.getByRole('link', { name: '← thorns' }).click()
        await expect(page.locator('[data-belief-row]')).toHaveText(/made-up words for what they share\s*under 1 thorn →/)
        await page.locator('[data-belief-row]').click()
        await page.locator('[data-belief-delete]').click()
        await expect(page.locator('[data-belief-ask]')).toContainText('delete this belief? no thorn is deleted.')
        await page.locator('[data-belief-delete-yes]').click()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(page.locator('[data-belief-row]')).toHaveCount(0)
        await expect(page.locator('[data-thorn]')).toHaveCount(3)
        ops = (await stored(page, OUTBOX)) || []
        expect(ops.some(o => o.kind === 'thorn.remove')).toBe(false)
        expect(ops.filter(o => o.kind === 'thorn.put').every(o => o.row.belief_id == null)).toBe(true)
      })

      test('a belief that is on the server: its words can be changed, and with no signal too', async ({ baseURL }) => {
        test.skip(width === 320, 'once, at 393')
        const list = many(3, i => ({ belief_id: i < 2 ? B_ONE : null, facts_other: [{ id: `o${i}`, text: `made-up against ${i}` }] }))
        await open(baseURL, `/threads/thorns/belief/${B_ONE}`, list, [belief(B_ONE, 'made-up belief', { noticed: [{ id: 'n1', text: 'made-up noticed', date_key: ago(0) }] })])
        await expect(page.locator('[data-belief-words]')).toHaveText('made-up belief')
        expect(await page.locator('[data-belief-lines] > li').evaluateAll(els => els.map(el => el.firstElementChild.textContent))).toEqual(['made-up noticed', 'made-up against 0', 'made-up against 1'])
        await page.context().setOffline(true)
        await page.locator('[data-belief-edit]').click()
        await page.locator('[data-belief-field]').fill('made-up belief, changed')
        await page.locator('[data-belief-save]').click()
        await expect(page.locator('[data-belief-words]')).toHaveText('made-up belief, changed')
        await page.locator('[data-belief-add]').click()
        await page.locator('[data-belief-line]').fill('made-up line with no signal')
        await page.locator('[data-belief-line-add]').click()
        await expect(page.locator('[data-belief-lines] > li')).toHaveCount(4)
        // one thing waits, once
        const ops = (await stored(page, OUTBOX)) || []
        expect(ops.map(o => [o.kind, o.id])).toEqual([['belief.put', B_ONE]])
        await page.context().setOffline(false)
      })
    })
  }
}

/* ── 52e: on a desktop ────────────────────────────────────────────────────
   The box is in the page's top line before "focus ⌘."; the whole right side
   turns to ink over the page, whose draft is underneath, untouched; the
   sidebar stays. Thorns, the patterns and a belief are pages in the
   sidebar; one opened, and looking again, are on the right. */

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[900, 700], [1440, 900]]) {
    test.describe(`thorns on a desktop (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })
      const open = async (baseURL, path, more = WITH) => {
        page = await samplePage(browser, baseURL, { width, height, insets: false, more })
        await go(page, path)
        await expect(page.locator('[data-frame]')).toBeVisible()
        return page
      }
      const pageField = p => p.locator('#desk-page-field')
      const box = p => p.locator('[data-page-top] [data-thorn-box]')
      const cmdEnter = p => p.keyboard.press('ControlOrMeta+Enter')
      // the right side's flow: in ink, in one column of 660px at most, in the middle
      const column = async () => {
        const [side, col] = await Promise.all([page.locator('[data-page]').boundingBox(), page.locator('[data-thorn-scroll]').boundingBox()])
        expect(col.width).toBeLessThanOrEqual(660.5)
        expect(col.x).toBeGreaterThanOrEqual(side.x - 0.5)
        expect(col.x + col.width).toBeLessThanOrEqual(side.x + side.width + 0.5)
        expect(Math.abs((col.x + col.width / 2) - (side.x + side.width / 2))).toBeLessThanOrEqual(1)
      }

      test('without thorns the page’s top line is as it was', async ({ baseURL }) => {
        await open(baseURL, '/today', { thorns: THORNS })
        await expect(page.locator('[data-page-top]')).toBeVisible()
        await expect(page.locator('[data-thorn-box]')).toHaveCount(0)
        expect(await page.locator('[data-page-top]').evaluate(el => [...el.children].map(c => c.tagName))).toEqual(['SPAN', 'BUTTON'])
      })

      test('the box is before "focus"; the right side turns to ink, the sidebar stays, the page’s draft is untouched', async ({ baseURL }) => {
        await open(baseURL, '/today')
        await pageField(page).fill('made-up words on the page')
        await expect.poll(async () => (await stored(page, PAGE_DRAFT))?.text).toBe('made-up words on the page')
        const b = box(page)
        await expect(b).toBeVisible()
        const [mine, focus] = await Promise.all([b.boundingBox(), page.locator('[data-page-top] button', { hasText: 'focus' }).boundingBox()])
        expect(mine.height).toBe(39)
        expect(mine.x + mine.width).toBeLessThan(focus.x)
        expect(Math.abs((mine.y + mine.height / 2) - (focus.y + focus.height / 2))).toBeLessThanOrEqual(1)

        await b.click()
        await atStep(page, 1)
        await expect.poll(() => bg(flow(page))).toBe(INK)
        // the whole right side, and only it
        const [side, ink, frame] = await Promise.all([page.locator('[data-page]').boundingBox(), flow(page).boundingBox(), page.locator('[data-frame]').boundingBox()])
        expect([Math.round(ink.x), Math.round(ink.y), Math.round(ink.width), Math.round(ink.height)]).toEqual([Math.round(side.x), Math.round(side.y), Math.round(side.width), Math.round(side.height)])
        expect(frame.x + frame.width).toBeLessThanOrEqual(ink.x + 1)
        await expect(page.locator('[data-frame] [data-tour="modes"], [data-frame] nav').first()).toBeVisible()
        await column()
        // the words did not come along, and the page's are where they were
        await expect(thoughtField(page)).toBeFocused()
        await expect(thoughtField(page)).toHaveValue('')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words on the page')
        expect(await stored(page, THORN_DRAFT)).toBeNull()

        // ⌘↵ is "next"
        await page.keyboard.type('a made-up thorn at a desk')
        await cmdEnter(page)
        await atStep(page, 2)
        await column()
        await fits(page, 'desk step 2')
        // Escape leaves with everything kept, and the page is as it was
        await page.keyboard.press('Escape')
        await expect(flow(page)).toHaveCount(0)
        await expect(pageField(page)).toHaveValue('made-up words on the page')
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn at a desk')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words on the page')
        // it is found where it was left; "back to your page ✕" leaves too
        await box(page).click()
        await atStep(page, 2)
        await page.getByRole('button', { name: /back to your page/ }).click()
        await expect(flow(page)).toHaveCount(0)
        expect((await stored(page, THORN_DRAFT))?.thought).toBe('a made-up thorn at a desk')
        // nothing was sent or queued by any of it
        expect(await waitingOps(page)).toEqual([])
      })

      test('the steps with keys only, to "done", and the page’s draft is still there', async ({ baseURL }) => {
        test.skip(width === 900, 'once, at 1440')
        await open(baseURL, '/today')
        await pageField(page).fill('made-up words on the page')
        await box(page).focus()
        await page.keyboard.press('Enter')
        await atStep(page, 1)
        await page.keyboard.type('a made-up thorn at a desk')
        for (let n = 2; n <= 5; n++) { await cmdEnter(page); await atStep(page, n); await column() }
        await page.locator('[data-thorn-fairer]').fill('made-up fairer words')
        await cmdEnter(page)
        await expect(flow(page)).toHaveCount(0)
        const ops = await waitingOps(page)
        expect(ops).toEqual([{ kind: 'thorn.put', id: ops[0].id, looked: true, rose: null, anchor: false }])
        expect(await stored(page, THORN_DRAFT)).toBeNull()
        await expect(pageField(page)).toHaveValue('made-up words on the page')
        expect((await stored(page, PAGE_DRAFT))?.text).toBe('made-up words on the page')
      })

      test('thorns are a page in the sidebar; one opened, and looking again, are on the right', async ({ baseURL }) => {
        await open(baseURL, '/threads/thorns')
        const sidebar = page.locator('[data-frame]')
        await expect(sidebar.locator('[data-thorns-page]')).toBeVisible()
        await expect(sidebar.locator('[data-thorn]')).toHaveCount(3)
        await sidebar.locator(`[data-thorn="${T_ROSE}"] [data-thorn-open]`).click()
        const one = page.locator('[data-page] [data-thorn-opened]')
        await expect(one).toBeVisible()
        await expect.poll(() => bg(one)).toBe(INK)
        // the sidebar still shows the page, and the address has not moved
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(sidebar.locator('[data-thorns-page]')).toBeVisible()
        await expect(one.locator('[data-thorn-back]')).toHaveText(/back to your page/)
        // it is at the right of the column, as in the steps, and the mark is at the left
        const [backBox, markBox, wordsBox] = await Promise.all([one.locator('[data-thorn-back]').boundingBox(), one.locator('[data-thorn-mark]').first().boundingBox(), one.locator('[data-thorn-words]').boundingBox()])
        expect(Math.abs((backBox.x + backBox.width) - (wordsBox.x + wordsBox.width))).toBeLessThanOrEqual(1)
        expect(Math.abs(markBox.x - wordsBox.x)).toBeLessThanOrEqual(4)
        expect(markBox.x + markBox.width).toBeLessThan(backBox.x)
        const [side, col] = await Promise.all([page.locator('[data-page]').boundingBox(), one.locator('[data-thorn-words]').boundingBox()])
        expect(col.width).toBeLessThanOrEqual(660.5)
        expect(col.x).toBeGreaterThanOrEqual(side.x)

        // looking again, on the right
        await one.locator('[data-thorn-again]').click()
        await atStep(page, 2)
        await expect(flow(page)).toHaveAttribute('data-thorn-mode', 'again')
        await expect(page.locator('[data-page] [data-thorn-flow]')).toBeVisible()
        await column()
        // the same place as it was on the opened thorn
        const stepBack = await page.getByRole('button', { name: /back to your page/ }).boundingBox()
        expect(Math.abs((stepBack.x + stepBack.width) - (backBox.x + backBox.width))).toBeLessThanOrEqual(1)
        expect(Math.abs(stepBack.y - backBox.y)).toBeLessThanOrEqual(1)
        for (let n = 3; n <= 5; n++) { await cmdEnter(page); await atStep(page, n) }
        const last = page.locator('#thorn-true-after')
        await last.focus()
        await page.keyboard.press('ArrowLeft')
        await expect(last).toHaveAttribute('aria-valuetext', '4 of 10')
        await cmdEnter(page)
        // the thorn again, with the new answer; the list in the sidebar has it too
        await expect(page.locator('[data-page] [data-thorn-opened] #thorn-open-after')).toHaveAttribute('aria-valuetext', '4 of 10')
        await expect(sidebar.locator(`[data-thorn="${T_ROSE}"] [data-thorn-change]`)).toHaveText('8 → 4')
        // Escape goes back to the page for words
        await page.keyboard.press('Escape')
        await expect(page.locator('[data-thorn-opened]')).toHaveCount(0)
        await expect(pageField(page)).toBeVisible()
        await expect(sidebar.locator('[data-thorns-page]')).toBeVisible()
      })

      test('"look at it →", an address and a rose’s "see it →" all open it on the right', async ({ baseURL }) => {
        test.skip(width === 900, 'once, at 1440')
        await open(baseURL, '/threads/thorns')
        await page.locator(`[data-thorn="${T_LATER}"] [data-thorn-look]`).click()
        await atStep(page, 2)
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await page.keyboard.press('Escape')
        await expect(flow(page)).toHaveCount(0)

        await go(page, `/threads/thorns/${T_OLD}`)
        await expect(page.locator('[data-page] [data-thorn-opened]')).toBeVisible()
        await expect(page).toHaveURL(/\/threads\/thorns$/)
        await expect(page.locator('[data-frame] [data-thorns-page]')).toBeVisible()
        await page.locator('[data-thorn-back]').click()
        await expect(page.locator('[data-thorn-opened]')).toHaveCount(0)

        // one that is not there closes by itself
        await go(page, '/threads/thorns/not-one')
        await expect(page.locator('[data-frame] [data-thorns-page]')).toBeVisible()
        await expect(page.locator('[data-thorn-opened]')).toHaveCount(0)

        await go(page, '/today')
        const t = page.locator('[data-frame] [data-wall-id="b-anchor"] button')
        await t.first().scrollIntoViewIfNeeded()
        await t.first().click()
        const grew = page.locator('[data-grew-from]')
        await expect(grew).toContainText('grew from a thorn, dec 28')
        await grew.locator('[data-see-thorn]').click()
        await expect(page.locator('[data-page] [data-thorn-opened]')).toBeVisible()
        await expect(page.locator('[data-page] [data-thorn-opened] [data-thorn-words]')).toHaveText(`made-up thought ${T_ROSE}`)
      })

      test('what keeps coming up and a belief are pages in the sidebar', async ({ baseURL }) => {
        const list = many(6, i => ({ habits: ['worst'], belief_id: i < 2 ? B_ONE : null, facts_other: [{ id: `o${i}`, text: `made-up against ${i}` }] }))
        await open(baseURL, '/threads/thorns', { ...ON, thorns: list, beliefs: [belief(B_ONE, 'made-up belief')] })
        const sidebar = page.locator('[data-frame]')
        await sidebar.locator('[data-patterns-link]').click()
        await expect(sidebar.locator('[data-patterns-page]')).toBeVisible()
        await expect(sidebar.locator('[data-patterns-end]')).toHaveText('a pattern, not a cause.')
        // (the right side is the page for words, as it was)
        await expect(pageField(page)).toBeVisible()
        await expect(page.locator('[data-page] [data-patterns-page]')).toHaveCount(0)
        const inside = async sel => {
          const [f, el] = await Promise.all([sidebar.boundingBox(), sidebar.locator(sel).boundingBox()])
          expect(el.x).toBeGreaterThanOrEqual(f.x)
          expect(el.x + el.width).toBeLessThanOrEqual(f.x + f.width + 0.5)
        }
        await inside('[data-patterns-page]')
        await sidebar.getByRole('link', { name: '← thorns' }).click()
        await sidebar.locator('[data-belief-row]').click()
        await expect(sidebar.locator('[data-belief-words]')).toHaveText('made-up belief')
        await inside('[data-belief-page]')
        await expect(sidebar.locator('[data-belief-lines] > li')).toHaveCount(2)
        // a thorn under it opens on the right
        await sidebar.locator('[data-belief-under]').click()
        await sidebar.locator(`[data-belief-thorn="${tid(0)}"] a`).click()
        await expect(page.locator('[data-page] [data-thorn-opened]')).toBeVisible()
        await expect(sidebar.locator('[data-belief-page]')).toBeVisible()
      })
    })
  }
}

/* Two windows, and a window that goes away without warning. */
for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  test.describe(`a thorn in two windows (${engineName})`, () => {
    let browser
    test.beforeAll(async () => { browser = await engine.launch() })
    test.afterAll(async () => { await browser?.close() })

    test('what is typed in one is in the other, a window that dies loses nothing, and it is kept once', async ({ baseURL }) => {
      const a = await samplePage(browser, baseURL, { more: ON })
      const context = a.context()
      await go(a, '/line')
      await a.locator('[data-thorn-box]').click()
      await atStep(a, 1)
      const b = await samplePage(browser, baseURL, { context, more: ON })
      await go(b, '/line')
      await b.locator('[data-thorn-box]').click()
      await atStep(b, 1)

      await a.locator('[data-thorn-thought]').fill('a made-up thorn in two windows')
      await expect(b.locator('[data-thorn-thought]')).toHaveValue('a made-up thorn in two windows')
      // the first window goes, with no warning
      await a.close({ runBeforeUnload: false })
      expect((await stored(b, THORN_DRAFT))?.thought).toBe('a made-up thorn in two windows')
      const c = await samplePage(browser, baseURL, { context, more: ON })
      await go(c, '/line')
      await c.locator('[data-thorn-box]').click()
      await expect(c.locator('[data-thorn-thought]')).toHaveValue('a made-up thorn in two windows')

      // kept in one: the other has nothing left to keep, and it waits once
      await c.locator('[data-thorn-later]').click()
      await expect(flow(c)).toHaveCount(0)
      await expect(b.locator('[data-thorn-thought]')).toHaveValue('')
      await expect(b.locator('[data-thorn-next]')).toBeDisabled()
      const ops = await waitingOps(b)
      expect(ops.map(o => o.kind)).toEqual(['thorn.put'])
      await go(b, '/threads/thorns')
      await expect(b.locator('[data-thorn]')).toHaveCount(1)
      await context.close()
    })
  })
}
