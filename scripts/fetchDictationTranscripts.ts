/**
 * Fill the empty tools/audios/**\/<id>.txt files with the plain transcript from
 * dailydictation.com, so `bun run srt` can align them.
 *
 *   bun run transcripts                     every part with an empty .txt
 *   bun run transcripts -- cam21            one cam (also: cam21-test-1, a full id)
 *   bun run transcripts -- cam21 --dry-run  only show which lesson URL each part maps to
 *   bun run transcripts -- --help
 *
 * It follows the manual steps: open the exercise list, open a lesson, switch to
 * the "Full transcript" tab, expand "Full Audio & Plain Transcript", copy the
 * text. One page at a time with a pause between lessons. A .txt that already
 * has text is never touched unless --force.
 */
import { access, mkdir, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

import { chromium, type Browser, type Locator, type Page } from 'playwright'

import {
  cleanTranscript,
  findTranscriptTargets,
  parseLessonKey,
  formatLessonKey,
  TRANSCRIPT_TITLE_PATTERN,
  type TranscriptTarget,
} from './lib/transcriptTargets'

const LIST_URL = 'https://dailydictation.com/exercises/ielts-listening'
const AUDIOS_ROOT = path.resolve('tools/audios')
const DEBUG_DIR = path.join(AUDIOS_ROOT, '.debug')
const MIN_TRANSCRIPT_CHARS = 200
const MAX_LIST_ROUNDS = 80
const MAX_LIST_PAGES = 40
const STEP_TIMEOUT_MS = 15_000
const CLICK_TIMEOUT_MS = 4000

interface Options {
  filters: string[]
  force: boolean
  dryRun: boolean
  headed: boolean
  delayMs: number
  browserPath: string | undefined
}

const USAGE = `Usage: bun run transcripts -- [cam21 | cam21-test-1 | cam21-test-1-part-1 ...] [options]

  --force       also redo parts whose .txt already has text
  --dry-run     list the matched lesson URLs, do not open any lesson
  --headed      show the browser window (to watch or to debug)
  --delay <ms>  pause between lessons (default 2500)
  --browser <path>  Chromium/Chrome executable (default: Playwright's own, else
                    the newest one found in ~/.cache/ms-playwright)
  --help        this text`

// MARK: Browser-side code (plain strings: tsx would inject helpers into
// functions passed to page.evaluate, and those do not exist in the page)

const READ_LINKS_SCRIPT = `Array.from(document.querySelectorAll('a[href]'), (a) => a.href)`

const SCROLL_END_SCRIPT = `window.scrollTo(0, document.body.scrollHeight)`

// The smallest element whose text is the box title, then the nearest ancestor
// that also holds the transcript. A <details> is used as is.
function buildExtractScript(patternSource: string): string {
  return `(() => {
    const pattern = new RegExp(${JSON.stringify(patternSource)}, 'i')
    const matches = Array.from(document.querySelectorAll('body *')).filter(
      (el) => pattern.test(el.textContent || '')
    )
    const title = matches.find(
      (el) => !Array.from(el.children).some((child) => pattern.test(child.textContent || ''))
    )
    if (!title) return ''
    const details = title.closest('details')
    if (details) return details.innerText
    const titleLength = (title.innerText || '').length
    let node = title
    for (let depth = 0; depth < 6 && node; depth += 1) {
      if ((node.innerText || '').length > titleLength + 200) return node.innerText
      node = node.parentElement
    }
    return ''
  })()`
}

// MARK: Arguments

function parseArgs(argv: string[]): Options {
  const options: Options = {
    filters: [],
    force: false,
    dryRun: false,
    headed: false,
    delayMs: 2500,
    browserPath: undefined,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''

    if (arg === '--help' || arg === '-h') {
      console.info(USAGE)
      process.exit(0)
    } else if (arg === '--force') options.force = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--headed') options.headed = true
    else if (arg === '--delay') {
      const value = Number(argv[(i += 1)])

      if (!Number.isFinite(value) || value < 0) fail('--delay needs a number')
      options.delayMs = value
    } else if (arg === '--browser')
      options.browserPath = argv[(i += 1)] || fail('--browser needs a path')
    else if (arg.startsWith('-')) fail(`Unknown option ${arg}\n\n${USAGE}`)
    else options.filters.push(arg.toLowerCase())
  }

  return options
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

// MARK: Browser

// Playwright wants the exact Chromium build it ships with. When that one is
// not downloaded, fall back to the newest build already in the cache.
async function findCachedChromium(headless: boolean): Promise<string | null> {
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    path.join(homedir(), '.cache', 'ms-playwright')
  const [prefix, executable] = headless
    ? [
        'chromium_headless_shell-',
        'chrome-headless-shell-linux64/chrome-headless-shell',
      ]
    : ['chromium-', 'chrome-linux64/chrome']
  const names = await readdir(cache).catch(() => [])
  const builds = names
    .filter(name => name.startsWith(prefix))
    .sort(
      (a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length))
    )

  for (const build of builds) {
    const candidate = path.join(cache, build, executable)

    if (
      await access(candidate).then(
        () => true,
        () => false
      )
    )
      return candidate
  }

  return null
}

async function findSystemBrowser(): Promise<string | null> {
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]

  for (const candidate of candidates) {
    const found = await access(candidate).then(
      () => true,
      () => false
    )

    if (found) return candidate
  }

  return null
}

async function launchBrowser(options: Options): Promise<Browser> {
  const headless = !options.headed

  try {
    return await chromium.launch({
      headless,
      executablePath: options.browserPath,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (options.browserPath || !message.includes("Executable doesn't exist"))
      throw error

    const fallback =
      (await findCachedChromium(headless)) ?? (await findSystemBrowser())

    if (!fallback)
      throw new Error(
        `${message}\nNo Chromium found. Run: bunx playwright install chromium`
      )

    console.info(`Playwright's own Chromium is missing, using ${fallback}`)

    return chromium.launch({ headless, executablePath: fallback })
  }
}

// MARK: Lesson index (list page -> one URL per cam/test/part)

async function readLessonLinks(page: Page): Promise<Map<string, string>> {
  const hrefs = await page.evaluate<string[]>(READ_LINKS_SCRIPT)
  const links = new Map<string, string>()

  for (const href of hrefs) {
    const { pathname } = new URL(href)
    const key = pathname.startsWith('/exercises/ielts-listening/')
      ? parseLessonKey(pathname)
      : null

    if (key && !links.has(formatLessonKey(key)))
      links.set(formatLessonKey(key), href)
  }

  return links
}

async function readPageLinks(page: Page): Promise<string[]> {
  const hrefs = await page.evaluate<string[]>(READ_LINKS_SCRIPT)

  return hrefs.filter(href => {
    const url = new URL(href)

    return (
      url.pathname === '/exercises/ielts-listening' &&
      url.searchParams.has('page')
    )
  })
}

// Scrolls and presses any "load more" button until no new lesson appears, then
// follows ?page=N links if the list is paginated.
async function crawlLessonIndex(
  page: Page,
  wanted: Set<string>
): Promise<Map<string, string>> {
  const index = new Map<string, string>()
  const queue = [LIST_URL]
  const visited = new Set<string>()

  while (queue.length > 0 && visited.size < MAX_LIST_PAGES) {
    const url = queue.shift()

    if (!url || visited.has(url)) continue
    visited.add(url)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle').catch(() => undefined)

    let quietRounds = 0

    for (
      let round = 0;
      round < MAX_LIST_ROUNDS && quietRounds < 3;
      round += 1
    ) {
      const before = index.size

      for (const [id, href] of await readLessonLinks(page))
        if (!index.has(id)) index.set(id, href)

      if ([...wanted].every(id => index.has(id))) return index

      await page.evaluate(SCROLL_END_SCRIPT)

      const more = page.getByRole('button', {
        name: /load more|show more|see more/i,
      })

      if ((await more.count()) > 0)
        await more
          .first()
          .click({ timeout: 3000 })
          .catch(() => undefined)

      await page.waitForTimeout(900)
      quietRounds = index.size === before ? quietRounds + 1 : 0
    }

    for (const next of await readPageLinks(page))
      if (!visited.has(next)) queue.push(next)
  }

  return index
}

// MARK: One lesson

// A full-page ad pop-up can cover the page and swallow a real mouse click. When
// the click cannot land, send the click event to the element itself instead.
async function clickElement(target: Locator): Promise<void> {
  await target
    .click({ timeout: CLICK_TIMEOUT_MS })
    .catch(() => target.dispatchEvent('click'))
}

async function openTranscriptTab(page: Page): Promise<void> {
  const candidates = [
    page.getByRole('tab', { name: /full transcript/i }),
    page.getByRole('link', { name: /full transcript/i }),
    page.getByRole('button', { name: /full transcript/i }),
    page.getByText(/full transcript/i),
  ]

  for (const candidate of candidates)
    if ((await candidate.count()) > 0) {
      await clickElement(candidate.first())

      return
    }
}

async function openTranscriptBox(page: Page): Promise<void> {
  const title = page.getByText(TRANSCRIPT_TITLE_PATTERN).first()

  await title.waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS })
  await title.scrollIntoViewIfNeeded()

  const alreadyOpen = await title.evaluate(
    `(el) => { const d = el.closest('details'); return !!d && d.open }`
  )

  if (alreadyOpen !== true) await clickElement(title)

  await page.waitForTimeout(600)
}

async function readTranscript(page: Page, url: string): Promise<string> {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await openTranscriptTab(page)
  await openTranscriptBox(page)

  const raw = await page.evaluate<string>(
    buildExtractScript(TRANSCRIPT_TITLE_PATTERN.source)
  )

  return cleanTranscript(raw)
}

async function dumpDebug(page: Page, id: string): Promise<string> {
  await mkdir(DEBUG_DIR, { recursive: true })

  const base = path.join(DEBUG_DIR, id)

  await writeFile(`${base}.html`, await page.content(), 'utf8')
  await page.screenshot({ path: `${base}.png`, fullPage: true })

  return base
}

// MARK: Main

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2))
  const targets = await findTranscriptTargets(AUDIOS_ROOT, options)

  if (targets.length === 0) {
    console.info('Nothing to do: every matched part already has a transcript.')

    return
  }

  console.info(`${targets.length} part(s) need a transcript.`)

  // One headless browser, one page, one lesson at a time (machine guard).
  const browser = await launchBrowser(options)

  try {
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()

    page.setDefaultNavigationTimeout(45_000)

    const index = await crawlLessonIndex(page, new Set(targets.map(t => t.id)))
    const missing: TranscriptTarget[] = []
    const failed: string[] = []
    let written = 0

    for (const target of targets) {
      const url = index.get(target.id)

      if (!url) {
        missing.push(target)
        console.info(`missing ${target.id} (no link on the exercise list)`)
        continue
      }

      if (options.dryRun) {
        console.info(`match   ${target.id} -> ${url}`)
        continue
      }

      try {
        const text = await readTranscript(page, url)

        if (text.length < MIN_TRANSCRIPT_CHARS) {
          const debug = await dumpDebug(page, target.id)

          throw new Error(
            `only ${text.length} characters found, expected a full transcript (saved ${debug}.html/.png)`
          )
        }

        await writeFile(target.textPath, `${text}\n`, 'utf8')
        written += 1
        console.info(
          `ok      ${target.id} (${text.split('\n').length} lines) -> ${path.relative(process.cwd(), target.textPath)}`
        )
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)

        failed.push(target.id)
        console.info(`failed  ${target.id}: ${reason}`)
        if (!reason.includes('saved '))
          await dumpDebug(page, target.id).catch(() => undefined)
      }

      await page.waitForTimeout(options.delayMs)
    }

    console.info(
      `\ndone: ${written} written, ${failed.length} failed, ${missing.length} without a link`
    )
    if (failed.length > 0 || missing.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
