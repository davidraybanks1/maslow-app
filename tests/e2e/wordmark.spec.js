/**
 * Phase 53a: the small mark in the top bar.
 *
 * "bloom scroll" is drawn now (one path, the two l's of "scroll" tall), where
 * it was type. On each screen that has the bar, at three phone widths and in
 * both engines, this puts the old type back in the mark's place and measures:
 * the bar and everything else in it are where they were to the pixel, and the
 * mark sits on the type's baseline at the type's left edge. The same again
 * with ink and ground changed over (the mark takes the colour it sits in).
 *
 * Needs no account. Synthetic data only (tests/e2e/lib/phoneSample.js).
 *
 *   npx playwright test tests/e2e/wordmark.spec.js
 */

import { test, expect, chromium, webkit } from 'playwright/test'
import { samplePage } from './lib/phoneSample.js'
import { go } from './lib/phoneScenes.js'

test.describe.configure({ timeout: 90_000, mode: 'parallel' })

const SCREENS = ['/today', '/threads', '/data', '/you', '/mandala/beauty', '/rewrite', '/threads/blooms']
// the drawing: units of 1/2048 of the letters' size (src/components/Wordmark.jsx)
const BOX = { width: 11115, height: 2167, baseline: 27, em: 2048 }

/* In the page: where the bar and what is in it are, with the mark as it is
   and then with the old type in its place. */
const measure = () => {
  const mark = document.querySelector('[data-wordmark]')
  let bar = mark.parentElement
  while (bar.parentElement && bar.getBoundingClientRect().width < window.innerWidth - 1) bar = bar.parentElement
  const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(n => Math.round(n * 100) / 100) }
  const others = () => [box(bar), ...[...bar.querySelectorAll('*')].filter(el => !el.closest('[data-wordmark], [data-old-mark]')).map(el => [el.tagName, ...box(el)])]
  const svg = mark.querySelector('svg')
  const size = parseFloat(getComputedStyle(mark).fontSize)
  const now = {
    size,
    mark: box(mark),
    svg: box(svg),
    fill: getComputedStyle(svg.querySelector('path')).fill,
    ink: getComputedStyle(bar).color,
    name: mark.getAttribute('aria-label'),
    role: mark.getAttribute('role'),
    words: mark.textContent,
    others: others(),
  }
  // the old mark: the type it was (bloom.module.css before phase 53)
  const old = document.createElement('span')
  old.dataset.oldMark = ''
  old.textContent = 'bloom scroll'
  old.style.cssText = `font-family: var(--bloom-font); font-weight: 800; letter-spacing: -.04em; line-height: 1; white-space: nowrap; font-size: ${size}px`
  const foot = document.createElement('i')
  foot.style.cssText = 'display: inline-block; width: 0; height: 0'
  old.append(foot)
  mark.replaceWith(old)
  const was = { old: box(old), baseline: foot.getBoundingClientRect().bottom, others: others() }
  old.replaceWith(mark)
  return { now, was }
}

for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  for (const [width, height] of [[320, 568], [393, 852], [430, 932]]) {
    test.describe(`the small mark (${engineName}, ${width})`, () => {
      let browser
      let page
      test.beforeAll(async () => { browser = await engine.launch() })
      test.afterAll(async () => { await browser?.close() })
      test.afterEach(async () => { await page?.context().close() })

      for (const path of SCREENS) {
        for (const ground of ['ground', 'ink']) {
          test(`${path}, on ${ground}: the bar is as it was, and the mark is where the type sat`, async ({ baseURL }) => {
            page = await samplePage(browser, baseURL, { width, height })
            await go(page, path)
            await page.waitForSelector('[data-wordmark]')
            if (ground === 'ink') {
              await page.addStyleTag({ content: '* { --bloom-ink: #F6F5F0 !important; --bloom-ground: #0C0C10 !important; }' })
            }
            await page.evaluate(() => document.fonts.ready)
            // (a colour that changes may take a moment to arrive: read it when it has settled)
            await page.waitForTimeout(400)
            const { now, was } = await page.evaluate(measure)
            const tag = `${path} ${width} ${ground}`

            // everything but the mark: to the pixel as with the type
            // (the bar's own box is the first of these, so its height is the same too)
            expect(now.others, tag).toEqual(was.others)
            expect(now.others.length, tag).toBeGreaterThan(1)

            // the mark: one line of its letters' size, on the type's baseline, at its left edge
            const unit = now.size / BOX.em
            expect(now.mark[3], tag).toBeCloseTo(was.old[3], 1)
            expect(now.mark[1], tag).toBeCloseTo(was.old[1], 1)
            expect(now.svg[0], tag).toBeCloseTo(was.old[0], 1)
            expect(now.svg[2], tag).toBeCloseTo(BOX.width * unit, 1)
            expect(now.svg[3], tag).toBeCloseTo(BOX.height * unit, 1)
            expect(now.svg[1] + now.svg[3] - BOX.baseline * unit, tag).toBeCloseTo(was.baseline, 1)
            // the tall l's rise above the line, and stay on the screen below the status bar
            expect(now.svg[1], tag).toBeLessThan(now.mark[1])
            expect(now.svg[1], tag).toBeGreaterThanOrEqual(59)
            expect(now.svg[0] + now.svg[2], tag).toBeLessThanOrEqual(width - 22)

            // in the colour it sits in, and the whole name for a screen reader
            expect(now.fill, tag).toBe(ground === 'ink' ? 'rgb(246, 245, 240)' : 'rgb(12, 12, 16)')
            expect(now.name).toBe('The Bloom Scroll')
            expect(now.role).toBe('img')
            expect(now.words).toBe('')
          })
        }
      }
    })
  }
}
