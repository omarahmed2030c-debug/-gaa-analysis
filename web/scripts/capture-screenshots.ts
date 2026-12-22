import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import {
  closeDemo,
  deliberateClick,
  openDemo,
  repositoryRoot,
  scrollToTop,
  uploadSampleClip,
} from './demo-shared.ts'

type Palette = number[][]
type GifEncoderApi = {
  GIFEncoder: () => {
    writeFrame: (pixels: Uint8Array, width: number, height: number, options: { palette: Palette; delay: number; repeat: number }) => void
    finish: () => void
    bytes: () => Uint8Array
  }
  quantize: (pixels: Uint8Array, maxColors: number) => Palette
  applyPalette: (pixels: Uint8Array, palette: Palette) => Uint8Array
}

const { GIFEncoder, quantize, applyPalette } = createRequire(import.meta.url)('gifenc') as GifEncoderApi
const outputDirectory = resolve(repositoryRoot, 'docs/screenshots')
const previewDirectory = resolve(repositoryRoot, 'demo')
await mkdir(outputDirectory, { recursive: true })
await mkdir(previewDirectory, { recursive: true })
const { browser, context, page, pageErrors, aiRequestCount } = await openDemo(1440, 900)
const screenshotFrames: Buffer[] = []

async function saveScreenshot(filename: string) {
  const screenshot = await page.screenshot({
    path: resolve(outputDirectory, filename),
    animations: 'disabled',
  })
  screenshotFrames.push(screenshot)
}

async function createGifPreview() {
  const width = 640
  const height = 400
  const pixelsPerFrame: Uint8Array[] = []

  for (const screenshot of screenshotFrames) {
    const base64Pixels = await page.evaluate(async (pngBase64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${pngBase64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 400
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not create a canvas for the GIF preview.')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let binary = ''
      for (let offset = 0; offset < data.length; offset += 0x8000) {
        binary += String.fromCharCode(...data.subarray(offset, offset + 0x8000))
      }
      return btoa(binary)
    }, screenshot.toString('base64'))
    pixelsPerFrame.push(Buffer.from(base64Pixels, 'base64'))
  }

  const palette = quantize(Buffer.concat(pixelsPerFrame), 256)
  const gif = GIFEncoder()
  for (const pixels of pixelsPerFrame) {
    gif.writeFrame(applyPalette(pixels, palette), width, height, { palette, delay: 900, repeat: 0 })
  }
  gif.finish()
  await writeFile(resolve(previewDirectory, 'demo-preview.gif'), gif.bytes())
}

try {
  await page.getByRole('button', { name: 'Preview another local video' }).waitFor({ state: 'visible' })
  await saveScreenshot('01-upload.png')

  await uploadSampleClip(page)
  const focusStyle = await page.addStyleTag({
    content: `
      .data-notice, .metrics-grid, .insights-grid, .event-table-panel { display: none !important; }
      .content { padding-top: 14px !important; padding-bottom: 8px !important; }
      .match-heading { margin-bottom: 10px !important; }
      .analysis-grid { margin-bottom: 8px !important; }
      .video-panel { min-height: 0 !important; }
      .video-player { aspect-ratio: 16 / 9 !important; max-height: 235px !important; }
    `,
  })
  await scrollToTop(page)
  const timeline = page.locator('.timeline-panel')
  await timeline.scrollIntoViewIfNeeded()
  await page.waitForTimeout(900)
  const preview = page.locator('video.video-player')
  if (!(await preview.isVisible()) || !(await timeline.isVisible())) {
    throw new Error('The preview and event timeline must both be visible in the timeline screenshot.')
  }
  await saveScreenshot('02-timeline.png')

  await focusStyle.evaluate((style) => style.parentNode?.removeChild(style))
  await page.getByRole('button', { name: 'Review queue 1' }).waitFor({ state: 'visible' })
  await deliberateClick(page, page.getByRole('button', { name: 'Review queue 1' }), 700)
  await scrollToTop(page)
  await page.getByRole('heading', { name: 'Review queue' }).waitFor({ state: 'visible' })
  await page.locator('.full-event-panel tbody tr').first().waitFor({ state: 'visible' })
  await page.waitForTimeout(800)
  await saveScreenshot('03-review-queue.png')

  await deliberateClick(page, page.getByRole('button', { name: 'Match analysis' }), 700)
  await scrollToTop(page)
  const pitchMap = page.getByRole('img', { name: 'Illustrative Gaelic football pitch map' })
  await pitchMap.waitFor({ state: 'visible' })
  await page.waitForTimeout(700)
  await saveScreenshot('04-pitch-map.png')

  await deliberateClick(page, page.getByRole('button', { name: 'Clips & events' }), 700)
  await scrollToTop(page)
  await page.getByRole('button', { name: 'CSV', exact: true }).waitFor({ state: 'visible' })
  await page.getByRole('button', { name: 'JSON', exact: true }).waitFor({ state: 'visible' })
  await saveScreenshot('05-export.png')
  await createGifPreview()
} finally {
  await closeDemo(browser, context, pageErrors, aiRequestCount)
}

console.log(`Captured screenshots in ${outputDirectory}`)
