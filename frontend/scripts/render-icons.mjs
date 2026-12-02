// Renders the PWA and Capacitor icons from scripts/brand-icon*.svg with Playwright's Chromium.
// Run after changing the mark:  node scripts/render-icons.mjs
// Android and iOS targets are written only when the native projects exist (npx cap add android|ios).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const here = new URL('.', import.meta.url)
const at = (path) => new URL(`../${path}`, import.meta.url)

/** [source svg, output path, size, options] */
const targets = [
  ['brand-icon.svg', 'public/icons/icon-192.png', 192],
  ['brand-icon.svg', 'public/icons/icon-512.png', 512],
  ['brand-icon.svg', 'public/icons/apple-touch-icon.png', 180],
  ['brand-icon-maskable.svg', 'public/icons/icon-maskable-512.png', 512],
  ['brand-icon.svg', 'public/icons/icon-1024.png', 1024],
]

if (existsSync(at('android/app/src/main/res'))) {
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
  for (const [density, scale] of Object.entries(densities)) {
    const dir = `android/app/src/main/res/mipmap-${density}`
    targets.push(['brand-icon-maskable.svg', `${dir}/ic_launcher.png`, 48 * scale])
    targets.push(['brand-icon-maskable.svg', `${dir}/ic_launcher_round.png`, 48 * scale, { round: true }])
    targets.push(['brand-icon-foreground.svg', `${dir}/ic_launcher_foreground.png`, 108 * scale, { transparent: true }])
  }
}
if (existsSync(at('ios/App/App/Assets.xcassets/AppIcon.appiconset'))) {
  // The App Store icon must be opaque and square; iOS applies its own corner mask.
  targets.push(['brand-icon-maskable.svg', 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024])
}

// Splash screens: the mark centred on the dark tile, at the size of each image the native template ships.
const pngSize = (path) => {
  const header = readFileSync(at(path))
  return [header.readUInt32BE(16), header.readUInt32BE(20)]
}
const splashes = []
if (existsSync(at('android/app/src/main/res'))) {
  for (const dir of readdirSync(at('android/app/src/main/res'))) {
    const path = `android/app/src/main/res/${dir}/splash.png`
    if (existsSync(at(path))) splashes.push(path)
  }
}
if (existsSync(at('ios/App/App/Assets.xcassets/Splash.imageset'))) {
  for (const name of readdirSync(at('ios/App/App/Assets.xcassets/Splash.imageset'))) {
    if (name.endsWith('.png')) splashes.push(`ios/App/App/Assets.xcassets/Splash.imageset/${name}`)
  }
}

const browser = await chromium.launch()
const page = await browser.newPage()
for (const [source, path, size, options = {}] of targets) {
  const svg = readFileSync(new URL(source, here), 'utf8').replace('<svg ', `<svg width="${size}" height="${size}" `)
  const clip = options.round ? 'border-radius:50%;overflow:hidden;' : ''
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;${clip}">${svg}</div></body></html>`,
  )
  writeFileSync(at(path), await page.screenshot({ type: 'png', omitBackground: Boolean(options.transparent || options.round) }))
  console.log(`${path} ${size}x${size}`)
}
const mark = readFileSync(new URL('brand-icon-foreground.svg', here), 'utf8')
for (const path of splashes) {
  const [width, height] = pngSize(path)
  const size = Math.round(Math.min(width, height) * 0.4)
  await page.setViewportSize({ width, height })
  await page.setContent(
    `<html><body style="margin:0;width:${width}px;height:${height}px;display:grid;place-items:center;background:#0f1714">${mark.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  )
  writeFileSync(at(path), await page.screenshot({ type: 'png' }))
  console.log(`${path} ${width}x${height}`)
}
await browser.close()
