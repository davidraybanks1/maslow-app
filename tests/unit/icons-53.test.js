import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

/* Phase 53d: the icon and the first moment. The icon files are the finished
   ones (the b with the long stem, on the app's off-white): this checks their
   sizes, that none has transparency, that the asset catalog names only files
   that are there, and that nothing paints the old cream before the launch. */

const at = p => resolve(process.cwd(), p)
const read = p => readFileSync(at(p), 'utf8')
const ICONS = 'ios/App/App/Assets.xcassets/AppIcon.appiconset'
const SPLASH = 'ios/App/App/Assets.xcassets/Splash.imageset'

// a PNG's size and whether it can be see-through, from its own header and chunks
function png(path) {
  const b = readFileSync(at(path))
  expect(b.subarray(1, 4).toString('latin1'), path).toBe('PNG')
  expect(b.subarray(12, 16).toString('latin1'), path).toBe('IHDR')
  const colour = b[25] // 0 grey, 2 rgb, 3 palette, 4 grey + alpha, 6 rgb + alpha
  let transparency = false
  for (let i = 8; i < b.length;) {
    const size = b.readUInt32BE(i)
    if (b.subarray(i + 4, i + 8).toString('latin1') === 'tRNS') transparency = true
    i += 12 + size
  }
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), alpha: colour === 4 || colour === 6 || transparency, bytes: b }
}

describe('the icon', () => {
  it('is there at every size the browser and the home screen ask for, with no transparency', () => {
    for (const [file, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['favicon-48.png', 48], ['favicon-32.png', 32], ['favicon-16.png', 16], ['AppStore-1024.png', 1024]]) {
      const p = png(`public/${file}`)
      expect([p.width, p.height], file).toEqual([size, size])
      expect(p.alpha, file).toBe(false)
    }
    // what index.html and the manifest name is there
    const html = read('index.html')
    for (const m of html.matchAll(/href="\/([\w-]+\.png)"/g)) expect(() => png(`public/${m[1]}`), m[1]).not.toThrow()
    for (const icon of JSON.parse(read('public/manifest.json')).icons) {
      const p = png(`public${icon.src}`)
      expect(`${p.width}x${p.height}`, icon.src).toBe(icon.sizes)
    }
  })

  it('has its light, dark and tinted files in the asset catalog: 1024 × 1024, no transparency', () => {
    const contents = JSON.parse(read(`${ICONS}/Contents.json`))
    const files = readdirSync(at(ICONS)).filter(f => f.endsWith('.png')).sort()
    // names only files that are there, and every file there is named
    expect(contents.images.map(i => i.filename).sort()).toEqual(files)
    expect(files).toEqual(['AppIcon-512@2x.png', 'AppIcon-dark.png', 'AppIcon-tinted.png'])
    for (const f of files) {
      const p = png(`${ICONS}/${f}`)
      expect([p.width, p.height], f).toEqual([1024, 1024])
      expect(p.alpha, f).toBe(false)
    }
    for (const i of contents.images) expect([i.idiom, i.platform, i.size], i.filename).toEqual(['universal', 'ios', '1024x1024'])
    const looks = Object.fromEntries(contents.images.map(i => [i.filename, i.appearances || null]))
    expect(looks['AppIcon-512@2x.png']).toBe(null)
    expect(looks['AppIcon-dark.png']).toEqual([{ appearance: 'luminosity', value: 'dark' }])
    expect(looks['AppIcon-tinted.png']).toEqual([{ appearance: 'luminosity', value: 'tinted' }])
    // the three are three pictures, and the light one is the App Store's
    const bytes = files.map(f => png(`${ICONS}/${f}`).bytes)
    expect(bytes[0].equals(bytes[1]) || bytes[0].equals(bytes[2]) || bytes[1].equals(bytes[2])).toBe(false)
    expect(png(`${ICONS}/AppIcon-512@2x.png`).bytes.equals(png('public/AppStore-1024.png').bytes)).toBe(true)
  })

  it('the splash is one plain square under every name the catalog has', () => {
    const contents = JSON.parse(read(`${SPLASH}/Contents.json`))
    const files = readdirSync(at(SPLASH)).filter(f => f.endsWith('.png'))
    for (const i of contents.images) expect(files, i.filename).toContain(i.filename)
    const first = png(`${SPLASH}/${files[0]}`)
    expect([first.width, first.height]).toEqual([2732, 2732])
    expect(first.alpha).toBe(false)
    for (const f of files) expect(png(`${SPLASH}/${f}`).bytes.equals(first.bytes), f).toBe(true)
  })
})

describe('the first moment', () => {
  it('is the app’s ground, in the page, the manifest and the native shell', () => {
    const html = read('index.html')
    expect(html).toContain('<style>html,body{background:#F6F5F0}</style>')
    expect(html).toContain('<meta name="theme-color" content="#F6F5F0" />')
    const manifest = JSON.parse(read('public/manifest.json'))
    expect([manifest.background_color, manifest.theme_color]).toEqual(['#F6F5F0', '#F6F5F0'])
    const cap = JSON.parse(read('capacitor.config.json'))
    expect([cap.ios.backgroundColor, cap.plugins.SplashScreen.backgroundColor]).toEqual(['#F6F5F0', '#F6F5F0'])
    // the same colour as the ground the launch is drawn on
    expect(read('src/index.css')).toMatch(/--bloom-ground:\s+#F6F5F0;/)
  })

  it('the old cream and the old wordmark face are nowhere in src, public, index.html or capacitor.config.json', () => {
    const walk = dir => readdirSync(at(dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))
    const files = [...walk('src'), ...walk('public'), 'index.html', 'capacitor.config.json']
    expect(files.filter(f => /bricolage|mark-dark/i.test(f))).toEqual([])
    for (const f of files.filter(f => /\.(jsx?|css|html|json|svg|md|webmanifest)$/.test(f))) {
      expect(read(f), f).not.toMatch(/#EFEADD|bricolage/i)
    }
    // onboarding's own cream is another colour, and still its own
    expect(read('src/index.css')).toMatch(/--loam-paper:\s+#EFEAE0;/)
  })
})
