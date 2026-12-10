// Publishes the built app to the install link (ADR-0027).
//
// The source of Life OS lives in a private repository. The link the member opens to install the app is served by
// GitHub Pages from a second, public repository that holds only the built files:
//
//   https://github.com/jeanoperario0-sketch/life-os-app   ->   https://jeanoperario0-sketch.github.io/life-os-app/
//
// Usage:  npm run publish:site                 build, then publish one commit
//         npm run publish:site -- --dry-run    build and prepare dist/, list what would be published, stop
//
// It builds the app for the base path /life-os-app/, takes a fresh copy of the public repository, replaces its files
// with the new build, and pushes one commit. It never force-pushes, and it touches no other repository. Nothing is
// pushed when the build is the same as what is already published. The dry run never touches the network.
//
// The built files are the app only: no member data is in them, and the app never sends data anywhere.

import { execFileSync, execSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE_REPO = 'https://github.com/jeanoperario0-sketch/life-os-app.git'
const SITE_URL = 'https://jeanoperario0-sketch.github.io/life-os-app/'
/** The path the site is served under; must match SITE_URL. */
const BASE = '/life-os-app/'
/**
 * Files of the public repository that are not part of the build and are kept as they are. CNAME: a custom domain,
 * should the owner ever give Life OS its own origin (docs/architecture/14-offline-local-first.md §1.1).
 */
const KEEP = new Set(['.git', 'README.md', '.nojekyll', 'CNAME'])

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const unknown = args.filter((a) => a !== '--dry-run')
if (unknown.length) {
  console.error(`Unknown option: ${unknown.join(' ')}. Use --dry-run, or nothing.`)
  process.exit(1)
}

const root = fileURLToPath(new URL('..', import.meta.url))
const run = (command, commandArgs, cwd = root) =>
  execFileSync(command, commandArgs, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
const git = (gitArgs, cwd) => run('git', gitArgs, cwd)
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

if (git(['status', '--porcelain'])) {
  if (!dryRun) fail('There are changes that are not committed. Commit them first, so the link shows what is in the repository.')
  console.warn('Dry run: there are changes that are not committed. A real publish refuses until they are; this build is stamped with the last commit.')
}

// LIFEOS_BASE is set here, in Node: Git Bash would rewrite "/life-os-app/" into a Windows path, which the build refuses.
// `npm run build` type-checks, builds and runs the precache check on dist/.
console.log(`Building Life OS for ${BASE}…`)
try {
  execSync('npm run build', { cwd: root, stdio: 'inherit', env: { ...process.env, LIFEOS_BASE: BASE } })
} catch {
  fail('The build or its precache check failed. Nothing was published.')
}

const dist = join(root, 'dist')
for (const name of ['index.html', 'sw.js', 'version.json']) {
  if (!existsSync(join(dist, name))) fail(`The build is missing ${name}. Nothing was published.`)
}
const index = readFileSync(join(dist, 'index.html'), 'utf8')
if (!index.includes(`href="${BASE}`)) fail(`dist/index.html was not built for ${BASE}. Nothing was published.`)
const { version, build } = JSON.parse(readFileSync(join(dist, 'version.json'), 'utf8'))
if (typeof version !== 'string' || typeof build !== 'string' || build === 'dev') {
  fail('dist/version.json has no version or build commit. Nothing was published.')
}

// GitHub Pages answers a deep link (…/life-os-app/today) with 404.html. Before the service worker is installed, that
// first visit must still open the app, so 404.html is the app's own page. Written after the precache check, which
// would otherwise ask for it to be precached; the worker never needs it (every page opens from index.html).
writeFileSync(join(dist, '404.html'), index)
// No Jekyll processing: Pages would hide files and folders whose names start with "_".
writeFileSync(join(dist, '.nojekyll'), '')

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => relative(dist, join(d.parentPath, d.name)).split(sep).join('/'))
  .sort()
const message = `Publish Life OS ${version} (build ${build})`

if (dryRun) {
  const bytes = files.reduce((sum, f) => sum + statSync(join(dist, f)).size, 0)
  console.log(`\nDry run: nothing was cloned, committed or pushed.`)
  console.log(`Would replace every file of ${SITE_REPO} except ${[...KEEP].join(', ')} with ${files.length} files (${bytes} bytes) from dist/:`)
  for (const f of files) console.log(`  ${f}`)
  console.log(`Commit message: ${message}`)
  console.log(`Install link: ${SITE_URL}`)
  process.exit(0)
}

const work = mkdtempSync(join(tmpdir(), 'lifeos-site-'))
try {
  git(['clone', '--quiet', '--depth', '1', SITE_REPO, work])
  if (git(['remote', 'get-url', 'origin'], work) !== SITE_REPO) throw new Error('The copy does not point at the install-link repository.')

  // Out with the old build, in with the new one.
  for (const name of readdirSync(work)) if (!KEEP.has(name)) rmSync(join(work, name), { recursive: true, force: true })
  cpSync(dist, work, { recursive: true })

  git(['add', '-A'], work)
  if (!git(['status', '--porcelain'], work)) {
    console.log(`The link already shows this build. Nothing to publish: ${SITE_URL}`)
  } else {
    git(['-c', `user.name=${git(['config', 'user.name'])}`, '-c', `user.email=${git(['config', 'user.email'])}`, 'commit', '--quiet', '-m', message], work)
    git(['push', '--quiet', 'origin', 'HEAD:main'], work)
    console.log(`Published ${message.slice('Publish '.length)}. It takes about a minute to show: ${SITE_URL}`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
