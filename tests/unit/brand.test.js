import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { APP_NAME, wordmarkLines } from '../../src/lib/brand'
import Wordmark from '../../src/components/Wordmark'

const read = p => readFileSync(resolve(process.cwd(), p), 'utf8')
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

describe('the name', () => {
  it('is The Bloom Scroll', () => {
    expect(APP_NAME).toBe('The Bloom Scroll')
  })

  it('splits the wordmark for where it has to fit, always the same three words', () => {
    expect(wordmarkLines(1)).toEqual(['the bloom scroll'])
    expect(wordmarkLines(2)).toEqual(['the bloom', 'scroll'])
    expect(wordmarkLines(3)).toEqual(['the', 'bloom', 'scroll'])
    expect(wordmarkLines()).toEqual(wordmarkLines(2))
    expect(wordmarkLines(7)).toEqual(wordmarkLines(2))
    for (const n of [1, 2, 3]) expect(wordmarkLines(n).join(' ')).toBe('the bloom scroll')
  })

  it('draws the wordmark with the full stop on the last line and the name for screen readers', () => {
    for (const lines of [1, 2, 3]) {
      const html = renderToStaticMarkup(createElement(Wordmark, { size: 30, lines }))
      expect(html).toContain(`aria-label="${APP_NAME}"`)
      expect(text(html).replace(/ \./, '.')).toBe('the bloom scroll.')
      expect(html).toMatch(/scroll<span class="[^"]*">\.<\/span><\/span><\/span>$/)
    }
  })

  it('is what the browser and the home screen show', () => {
    const html = read('index.html')
    expect(html).toContain('<title>The Bloom Scroll</title>')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="The Bloom Scroll" />')
    expect(html).toContain('content="A private place to keep what matters to you, and see what’s in it."')
    const manifest = JSON.parse(read('public/manifest.json'))
    expect(manifest.name).toBe('The Bloom Scroll')
    expect(manifest.short_name.length).toBeLessThanOrEqual(12) // the home-screen label truncates past ~12
  })

  it('no longer says Loam anywhere a person reads it in the renamed screens', () => {
    const files = [
      'index.html', 'public/manifest.json',
      'src/screens/Onboarding/flow/screens/WelcomeScreen.jsx',
      'src/screens/Onboarding/flow/screens/HypothesesScreen.jsx',
      'src/screens/Onboarding/flow/screens/HowScreen.jsx',
      'src/screens/Onboarding/OnboardingAccount.jsx',
      'src/components/ProfileMenu.jsx', 'src/components/PracticeSheet.jsx',
      'src/components/LoadingScreen.jsx', 'src/components/AppHeader.jsx', 'src/components/Wordmark.jsx',
    ]
    for (const f of files) {
      // strip comments, CSS-token and storage-key names, and the hosted policy URL
      const visible = read(f)
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
        .replace(/--loam-[\w-]+|loam_[\w]+|loamdaybook\.com|Loam[A-Z]\w*|loam\.practiceProgress/g, '')
      expect(visible, f).not.toMatch(/\bloam\b/i)
    }
  })

  it('keeps the care line', () => {
    expect(read('src/screens/Onboarding/OnboardingAccount.jsx')).toContain('The Bloom Scroll is for self-reflection, not medical care.')
    expect(read('src/components/ProfileMenu.jsx')).toContain('the bloom scroll is for self-reflection, not medical care.')
  })
})
