// Checks a finished build (dist/) can open offline: every file the app loads is in the service worker's precache
// list, every precache entry exists, no precache entry or manifest path is absolute (the build must work under any
// base path, e.g. /life-os-app/), and the manifest id is that base path. Run after `npm run build`: `npm run check:precache`. Exits 1 on any problem.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const dist = path.resolve(import.meta.dirname, '..', 'dist')
const sw = readFileSync(path.join(dist, 'sw.js'), 'utf8')
const match = sw.match(/const PRECACHE = (\[[^\]]*\])/)
if (!match) throw new Error('dist/sw.js has no PRECACHE list')
const precache = JSON.parse(match[1])

const shipped = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => path.relative(dist, path.join(d.parentPath, d.name)).split(path.sep).join('/'))

// What the app needs offline: pages, scripts (including the database worker), styles, wasm, fonts, icons, manifest.
const needed = shipped.filter(
  (f) => f !== 'sw.js' && f !== 'version.json' && !f.endsWith('.map') && /\.(html|js|css|wasm|woff2?|png|svg|ico|webmanifest)$/.test(f),
)

const problems = [
  ...needed.filter((f) => !precache.includes(f)).map((f) => `not precached: ${f}`),
  ...precache.filter((f) => !shipped.includes(f)).map((f) => `precached but not in dist: ${f}`),
  ...precache.filter((f) => f.startsWith('/')).map((f) => `absolute precache path: ${f}`),
]
const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.webmanifest'), 'utf8'))
for (const value of [manifest.start_url, manifest.scope, ...manifest.icons.map((i) => i.src)]) {
  if (value.startsWith('/')) problems.push(`absolute manifest path: ${value}`)
}
// The id is the base path the page links the manifest from (e.g. /life-os-app/), never the shared site root of a sub-path build.
const linked = readFileSync(path.join(dist, 'index.html'), 'utf8').match(/<link rel="manifest" href="([^"]*)manifest\.webmanifest"/)
if (!linked) problems.push('index.html does not link manifest.webmanifest')
else if (manifest.id !== linked[1]) problems.push(`manifest id ${manifest.id} is not the base path ${linked[1]}`)

const kinds = (ext) => needed.filter((f) => f.endsWith(ext)).length
console.log(
  `dist: ${needed.length} files the app loads (${kinds('.js')} js, ${kinds('.css')} css, ${kinds('.wasm')} wasm, ` +
    `${needed.filter((f) => /\.woff2?$/.test(f)).length} fonts, ${needed.filter((f) => f.startsWith('icons/')).length} icons); ` +
    `precache: ${precache.length} entries`,
)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('precache check passed: every file the app loads is precached, all paths relative')
