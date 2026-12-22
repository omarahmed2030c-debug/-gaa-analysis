import { stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { getInitialEvents } from '../src/lib/events.ts'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
export const repositoryRoot = resolve(scriptDirectory, '../..')
export const sampleClipPath = resolve(repositoryRoot, 'web/public/media/gaelic-football-point.mp4')
export const appUrl = process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:4173'

export async function openDemo(width: number, height: number, recordVideoDir?: string) {
  const clip = await stat(sampleClipPath)
  if (clip.size >= 2_900_000) {
    throw new Error(`Bundled sample clip must be under 2.9 MB; found ${clip.size} bytes.`)
  }

  const browser = await chromium.launch({ headless: true })
  const contextOptions = {
    acceptDownloads: true,
    viewport: { width, height },
    ...(recordVideoDir ? { recordVideo: { dir: recordVideoDir, size: { width, height } } } : {}),
  }
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  const pageErrors: string[] = []
  let aiRequestCount = 0

  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/api/ai-suggest', async (route) => {
    aiRequestCount += 1
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'AI calls are disabled during local demo recording.' }),
    })
  })
  await page.addInitScript((events) => {
    localStorage.setItem('gaa-demo-events-v2', JSON.stringify(events))
    localStorage.removeItem('gaa-demo-events')
  }, demoEvents())
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Match analysis' })).toBeVisible()
  await page.waitForFunction(() => document.visibilityState === 'visible')
  await page.waitForFunction(() => {
    const video = document.querySelector('video')
    return Boolean(video && video.readyState >= 1 && video.duration > 0)
  }, undefined, { timeout: 30_000 })

  return {
    browser,
    context,
    page,
    pageErrors,
    get aiRequestCount() { return aiRequestCount },
  }
}

function demoEvents() {
  const events = getInitialEvents()
  const pendingEvent = events.find((event) => event.id === 'manual-clip-break-13')
  if (!pendingEvent) throw new Error('Expected the manually tagged review event to exist.')

  pendingEvent.status = 'needs_review'
  return events
}

export async function uploadSampleClip(page: Page) {
  const uploadButton = page.getByRole('button', { name: 'Preview another local video' })
  await deliberateClick(page, uploadButton)
  await page.locator('input[type="file"]').setInputFiles(sampleClipPath)
  await expect(page.locator('.local-video-note')).toContainText('gaelic-football-point.mp4')
  await page.waitForFunction(() => {
    const video = document.querySelector('video')
    return Boolean(video && video.readyState >= 2 && video.duration > 0)
  }, undefined, { timeout: 30_000 })
}

export async function deliberateClick(page: Page, locator: Locator, pauseAfter = 700) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) throw new Error('Could not locate a visible control for the demo.')

  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y, { steps: 24 })
  await page.waitForTimeout(650)
  await page.mouse.click(x, y, { delay: 90 })
  await page.waitForTimeout(pauseAfter)
}

export async function scrollToTop(page: Page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await page.waitForTimeout(750)
}

export async function closeDemo(browser: Browser, context: BrowserContext, pageErrors: string[], aiRequestCount: number) {
  await context.close()
  await browser.close()
  if (aiRequestCount !== 0) throw new Error(`Unexpectedly made ${aiRequestCount} AI Suggest request(s).`)
  if (pageErrors.length) throw new Error(`Browser error: ${pageErrors.join('; ')}`)
}
