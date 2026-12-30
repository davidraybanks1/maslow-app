/**
 * Every phone screen, and how to get to it, with the made-up sample data
 * (phoneSample.js). Shared by the phone comparison (phone-same.spec.js) and
 * the desktop's sidebar, which draws the same screens (desktop-frame.spec.js).
 */

import { expect } from 'playwright/test'
import { ago } from './phoneSample.js'

export const settle = async page => {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(350)
  await steady(page)
}
/* A tile's words are set at the largest size that fits (useFitText), measured
   when the tile is drawn and again when its box changes. A font that finishes
   loading after that is not measured again, so the size a tile lands on
   depended on timing, and the same commit gave two pictures. On a phone the
   width goes 1px narrower and back here: every box changes, so every tile is
   measured once more with its font there, and the picture is the same each
   time. (Not on a desktop: 900px is where the layout turns.) */
const steady = async page => {
  const v = page.viewportSize()
  if (!v || v.width >= 600) return
  await page.setViewportSize({ width: v.width - 1, height: v.height })
  await page.waitForTimeout(120)
  await page.setViewportSize(v)
  await page.waitForTimeout(200)
}
export const go = async (page, path) => {
  await page.goto(path)
  await expect(page.locator('#root > *').first()).toBeVisible()
  await settle(page)
}
// the page's own scroller ([data-scroll]): to a place, or to its end
const scrollTo = (page, top) => page.evaluate(y => { const el = document.querySelector('[data-scroll]'); el.scrollTop = y === 'end' ? el.scrollHeight : y }, top)
const tap = async (page, locator) => { await expect(locator.first()).toBeVisible(); await locator.first().click(); await settle(page) }
const capture = (page, detail) => page.evaluate(d => window.dispatchEvent(new CustomEvent('maslow:open-capture', { detail: d })), detail)
const bloom = async (page, id) => {
  await go(page, '/threads/blooms')
  const tile = page.locator(`[data-wall-id="${id}"] button, [data-bloom-tile="${id}"] button`)
  await tile.first().scrollIntoViewIfNeeded()
  await tap(page, tile)
  await expect(page.locator('[data-open-card]')).toBeVisible()
}
const profile = async page => {
  await go(page, '/today')
  await tap(page, page.locator('[data-tour="profile"]'))
  await expect(page.getByRole('heading', { name: 'Dana' })).toBeVisible()
}

/* Every phone screen: [name, how to get there]. */
export const SCENES = [
  ['today-top', async page => { await go(page, '/today') }],
  ['today-middle', async page => { await go(page, '/today'); await scrollTo(page, 520); await settle(page) }],
  ['today-end', async page => { await go(page, '/today'); await scrollTo(page, 'end'); await settle(page); await scrollTo(page, 'end'); await settle(page) }],
  ['today-edit', async page => { await go(page, '/today'); await page.locator('[data-edit-square]').scrollIntoViewIfNeeded(); await tap(page, page.locator('[data-edit-square]')) }],
  ['today-need', async page => { await go(page, '/today'); await tap(page, page.locator('[data-tour="modes"] [role="listitem"] button').filter({ hasText: 'beauty' })) }],
  ['today-anchor-open', async page => { await go(page, '/today'); const t = page.locator('[data-wall-id="b-anchor"] button'); await t.first().scrollIntoViewIfNeeded(); await tap(page, t); await expect(page.locator('[data-open-card]')).toBeVisible() }],
  ['threads', async page => { await go(page, '/threads') }],
  ['threads-end', async page => { await go(page, '/threads'); await scrollTo(page, 'end'); await settle(page) }],
  ['threads-by-day', async page => { await go(page, '/threads'); await tap(page, page.getByRole('button', { name: /by day/ }).or(page.getByRole('link', { name: /by day/ }))) }],
  ['threads-by-tag', async page => { await go(page, '/threads'); await tap(page, page.getByRole('button', { name: /by tag/ }).or(page.getByRole('link', { name: /by tag/ }))) }],
  ['threads-most-active', async page => { await go(page, '/threads'); await tap(page, page.getByRole('button', { name: /most active/ }).or(page.getByRole('link', { name: /most active/ }))) }],
  ['tag-page', async page => { await go(page, '/threads/tag/tag/kids'); await expect(page.locator('[data-entry]').first()).toBeVisible() }],
  ['tag-page-need', async page => { await go(page, '/threads/tag/need/rest') }],
  ['tag-page-end', async page => { await go(page, '/threads/tag/tag/kids'); await expect(page.locator('[data-entry]').first()).toBeVisible(); await scrollTo(page, 'end'); await settle(page) }],
  ['entry-open', async page => { await go(page, '/threads/tag/tag/kids'); await tap(page, page.locator('[data-entry="o-3"] button')) }],
  ['blooms', async page => { await go(page, '/threads/blooms'); await expect(page.locator('[data-wall-id]').first()).toBeVisible() }],
  ['blooms-end', async page => { await go(page, '/threads/blooms'); await expect(page.locator('[data-wall-id]').first()).toBeVisible(); await scrollTo(page, 'end'); await settle(page) }],
  ...['b-entry', 'b-quote', 'b-photo', 'b-link', 'b-link2', 'b-sound', 'b-anchor'].map(id => [`bloom-open-${id.slice(2)}`, page => bloom(page, id)]),
  ['data-chart', async page => { await go(page, '/data') }],
  ['data-chart-end', async page => { await go(page, '/data'); await scrollTo(page, 'end'); await settle(page) }],
  ['data-week', async page => { await go(page, '/data'); await tap(page, page.getByRole('button', { name: 'week', exact: true })) }],
  ['data-calendar', async page => { await go(page, '/data'); await tap(page, page.locator('[data-view="calendar"]')) }],
  ['data-day', async page => { await go(page, '/data'); await tap(page, page.locator('[data-view="calendar"]')); await tap(page, page.locator(`[data-calendar] [data-day="${ago(5)}"]`)); await expect(page.locator('[data-day-page]')).toBeVisible() }],
  ['data-day-empty', async page => { await go(page, '/data'); await tap(page, page.locator('[data-view="calendar"]')); await tap(page, page.locator(`[data-calendar] [data-day="${ago(3)}"]`)); await expect(page.locator('[data-day-page]')).toBeVisible() }],
  ['data-need', async page => { await go(page, '/data'); await scrollTo(page, 'end'); await settle(page); await tap(page, page.locator('[data-scroll]').getByRole('button', { name: /beauty/ })) }],
  ['profile', async page => { await profile(page) }],
  ['profile-reminders', async page => { await profile(page); await tap(page, page.getByRole('region', { name: 'profile' }).or(page.getByRole('dialog', { name: 'profile' })).getByRole('button', { name: /reminders/ })) }],
  ['profile-tags', async page => { await profile(page); await tap(page, page.getByRole('button', { name: /^tags,/ })) }],
  ['password', async page => { await go(page, '/password') }],
  ['make-it-yours', async page => { await go(page, '/you') }],
  ['make-it-yours-end', async page => { await go(page, '/you'); await scrollTo(page, 'end'); await settle(page) }],
  ['need-screen', async page => { await go(page, '/mandala/rest') }],
  ['rewrite', async page => { await go(page, '/rewrite') }],
  ['needs', async page => { await go(page, '/canvas') }],
  ['practices', async page => { await go(page, '/practices') }],
  ['practices-end', async page => { await go(page, '/practices'); await scrollTo(page, 'end'); await settle(page) }],
  ['add', async page => { await go(page, '/threads'); await tap(page, page.locator('[data-add-plus]')); await expect(page.getByRole('dialog', { name: 'add' })).toBeVisible() }],
  ['add-bloom', async page => { await go(page, '/threads'); await tap(page, page.locator('[data-add-plus]')); await tap(page, page.getByRole('dialog', { name: 'add' }).getByRole('button', { name: /bloom/ })) }],
  ['add-words', async page => { await go(page, '/threads'); await capture(page, { kind: 'words', onToday: true, needId: null }); await settle(page) }],
  ['add-link', async page => { await go(page, '/threads'); await capture(page, { kind: 'link', onToday: true, needId: null }); await settle(page) }],
  ['add-photo', async page => { await go(page, '/threads'); await page.evaluate(() => { HTMLInputElement.prototype.click = function () {} }); await capture(page, { kind: 'photo', onToday: false, needId: 'rest' }); await settle(page) }],
  ['add-sound', async page => { await go(page, '/threads'); await capture(page, { kind: 'sound', onToday: false, needId: null }); await settle(page) }],
  ['line', async page => { await go(page, '/line') }],
  ['line-typed', async page => { await go(page, '/line'); await page.locator('textarea').first().fill('the power was out until four. we ate everything in the freezer.'); await settle(page) }],
]
