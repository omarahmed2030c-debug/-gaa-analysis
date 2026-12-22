import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  deliberateClick,
  openDemo,
  repositoryRoot,
  scrollToTop,
  uploadSampleClip,
} from './demo-shared.ts'

const outputPath = resolve(repositoryRoot, 'demo/demo.webm')
const temporaryDirectory = await mkdtemp(join(tmpdir(), 'gaa-demo-video-'))
await mkdir(resolve(repositoryRoot, 'demo'), { recursive: true })

const { browser, context, page, pageErrors, aiRequestCount } = await openDemo(1280, 720, temporaryDirectory)
const video = page.video()
if (!video) throw new Error('Playwright video recording did not start.')

try {
  await page.waitForTimeout(1_100)
  await uploadSampleClip(page)
  await page.waitForTimeout(1_200)

  const previewVideo = page.locator('video.video-player')
  await previewVideo.evaluate(async (element) => {
    const videoElement = element as HTMLVideoElement
    videoElement.muted = true
    await videoElement.play()
  })
  await page.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0)
  await page.waitForTimeout(1_800)
  await previewVideo.evaluate((element) => (element as HTMLVideoElement).pause())

  await page.locator('.timeline-panel').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1_300)
  await deliberateClick(page, page.getByRole('button', { name: 'Play Break at 00:13' }), 900)
  await page.waitForTimeout(900)

  await page.locator('.event-table-panel').scrollIntoViewIfNeeded()
  await page.waitForTimeout(900)
  await deliberateClick(page, page.getByRole('button', { name: 'Edit event at 00:13' }), 650)
  await page.getByRole('dialog', { name: 'Edit event' }).waitFor({ state: 'visible' })
  await page.waitForTimeout(1_200)
  await deliberateClick(page, page.getByRole('button', { name: 'Close dialog' }), 400)

  await scrollToTop(page)
  await deliberateClick(page, page.getByRole('button', { name: 'Review queue 1' }), 1_000)
  await page.getByRole('heading', { name: 'Review queue' }).waitFor({ state: 'visible' })
  await page.waitForTimeout(1_000)
  await deliberateClick(page, page.getByRole('button', { name: 'Confirm', exact: true }), 700)
  await page.getByRole('status').filter({ hasText: 'Event confirmed.' }).waitFor({ state: 'visible' })
  await page.waitForTimeout(900)

  await deliberateClick(page, page.getByRole('button', { name: 'Match analysis' }), 900)
  await scrollToTop(page)
  const pitchPanel = page.locator('.pitch-panel')
  await pitchPanel.scrollIntoViewIfNeeded()
  await page.getByRole('img', { name: 'Illustrative Gaelic football pitch map' }).waitFor({ state: 'visible' })
  await page.waitForTimeout(1_400)
  const pitchBounds = await pitchPanel.boundingBox()
  const viewport = page.viewportSize()
  if (!pitchBounds || !viewport || pitchBounds.y < 0 || pitchBounds.y + pitchBounds.height > viewport.height + 2) {
    throw new Error('The full pitch map must fit in the recording viewport.')
  }

  await scrollToTop(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    deliberateClick(page, page.getByRole('button', { name: 'CSV', exact: true }), 800),
  ])
  if (download.suggestedFilename() !== 'gaa-demo-events.csv') {
    throw new Error(`Unexpected CSV export: ${download.suggestedFilename()}`)
  }
  await page.waitForTimeout(2_800)
  if (aiRequestCount !== 0) throw new Error(`Unexpectedly made ${aiRequestCount} AI Suggest request(s).`)
  if (pageErrors.length) throw new Error(`Browser error: ${pageErrors.join('; ')}`)
} finally {
  await context.close()
  try {
    await video.saveAs(outputPath)
  } finally {
    await browser.close()
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

console.log(`Recorded demo video: ${outputPath}`)
