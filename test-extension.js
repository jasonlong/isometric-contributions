import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import puppeteer from 'puppeteer'
import { chromePath } from './scripts/chrome-path.js'

const filterTtyWarning = (stream) => {
  const originalWrite = stream.write.bind(stream)
  stream.write = (chunk, encoding, callback) => {
    const message = typeof chunk === 'string' ? chunk : chunk?.toString?.()
    if (message?.includes('Opening `/dev/tty` failed')) {
      return true
    }

    return originalWrite(chunk, encoding, callback)
  }
}

filterTtyWarning(process.stderr)
filterTtyWarning(process.stdout)

const canvas = '#isometric-contributions'
const snapshot = (page) =>
  page.$eval(canvas, async (el) => {
    // Native checkboxes change before the chart redraws.
    await new Promise(requestAnimationFrame)
    return el.toDataURL()
  })

async function checkPermissions(dir) {
  const manifest = JSON.parse(
    await readFile(path.join(dir, 'manifest.json'), 'utf8')
  )
  for (const key of [
    'permissions',
    'optional_permissions',
    'optional_host_permissions'
  ]) {
    assert.deepEqual(
      manifest[key] ?? [],
      [],
      `Unexpected ${key} in Chrome build`
    )
  }
  assert.deepEqual(manifest.host_permissions, ['https://github.com/'])
  assert.deepEqual(
    manifest.content_scripts.flatMap((script) => script.matches),
    ['https://github.com/*']
  )
}

async function checkLinkedDays(page) {
  console.log('Checking linked highlights, keyboard navigation and hover…')
  await page.hover('[data-ic-metric="best"]')
  await page.waitForSelector('.js-calendar-graph.ic-preview .ic-in-range')
  const best = await page.$$eval('.ic-in-range', (cells) =>
    cells.map((cell) => cell.dataset.date)
  )
  assert.equal(best.length, 1, 'Best day should highlight exactly one square')
  await page.hover(`.js-calendar-graph td[data-date="${best[0]}"]`)
  await page.waitForSelector(`.ic-readout time[datetime="${best[0]}"]`)
  assert.ok(await page.$(`td.ic-highlight[data-date="${best[0]}"]`))
  await page.hover('.js-calendar-graph-table thead')
  await page.waitForSelector('.ic-readout time', { hidden: true })

  await page.focus(canvas)
  await page.keyboard.press('Home')
  await page.waitForSelector('td.ic-highlight')
  const first = await page.$eval('td.ic-highlight', (el) => el.dataset.date)
  await page.keyboard.press('ArrowDown')
  const next = new Date(first)
  next.setUTCDate(next.getUTCDate() + 1)
  await page.waitForSelector(
    `.ic-readout time[datetime="${next.toISOString().slice(0, 10)}"]`
  )
  await page.keyboard.press('Escape')
  await page.waitForSelector('td.ic-highlight', { hidden: true })
  await page.keyboard.press('Tab')
  await page.waitForSelector('[data-ic-metric="week"].ic-preview')

  // Aim inside a painted bar even when the profile's activity changes.
  const { x, y } = await page.$eval(canvas, (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    const rect = el.getBoundingClientRect()
    const column = el
      .getContext('2d')
      .getImageData(el.width / 2, 0, 1, el.height).data
    const rows = []
    for (let row = 0; row < el.height; row++)
      if (column[row * 4 + 3]) rows.push(row)
    if (!rows.length)
      throw new Error('No contributions drawn across the center of the canvas')
    return {
      x: rect.left + rect.width / 2,
      y:
        rect.top + (rect.height * rows[Math.floor(rows.length / 2)]) / el.height
    }
  })
  await page.mouse.move(x, y)
  await page.waitForSelector('td.ic-highlight')
  assert.equal(
    await page.$('.ic-preview'),
    null,
    'Moving onto a bar should dismiss the focused metric'
  )
  assert.equal(
    await page.$eval('.ic-readout time', (el) => el.dateTime),
    await page.$eval('td.ic-highlight', (el) => el.dataset.date)
  )
  await page.hover('#ic-total-count')
  await page.waitForSelector('.ic-readout time', { hidden: true })
  assert.equal(
    await page.$('.ic-preview'),
    null,
    'Total should not isolate any days'
  )
}

async function checkControls(page) {
  console.log(
    'Checking Log scale, Flatten, drag rotation, Reset and the drag hint…'
  )
  await page.$eval(canvas, (el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  )
  await page.hover('.ic-flat')
  await page.waitForSelector('.ic-drag-hint', { visible: true })
  await page.waitForSelector('.ic-readout time', { hidden: true })
  assert.ok(await page.$('.ic-reset:disabled'), 'Reset should start disabled')
  const original = await snapshot(page)
  await page.click('.ic-log')
  await page.waitForSelector('.ic-log:checked')
  assert.ok(await page.$('.ic-reset:enabled'), 'Log scale should enable Reset')
  const log = await snapshot(page)
  assert.ok(log !== original, 'Log scale did not change the rendered graph')
  await page.focus('.ic-flat')
  await page.keyboard.press('Space')
  await page.waitForSelector('.ic-flat:checked')
  const flat = await snapshot(page)
  assert.ok(flat !== log, 'Flatten did not change the rendered graph')
  // Exercise the real animated return after taking deterministic snapshots.
  await page.emulateMediaFeatures([
    { name: 'prefers-reduced-motion', value: 'no-preference' }
  ])
  const box = await (await page.$(canvas)).boundingBox()
  const cy = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, cy)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, cy, { steps: 6 })
  await page.mouse.up()
  await page.hover('.ic-reset')
  await page.waitForSelector('.ic-drag-hint', { hidden: true })
  await page.waitForSelector('.ic-readout time', { hidden: true })
  assert.ok(
    (await snapshot(page)) !== flat,
    'Dragging did not rotate the graph'
  )
  await page.click('.ic-reset')
  await page.waitForSelector('.ic-drag-hint', { visible: true })
  assert.ok(await page.$('.ic-reset:disabled'))
  assert.ok(await page.$('.ic-flat:not(:checked)'))
  assert.ok(await page.$('.ic-log:not(:checked)'))
  assert.ok(
    (await snapshot(page)) === original,
    'Reset did not restore the original graph'
  )
}

const validateNumberIsNonNegative = (number) => {
  const value = Number.parseInt(number.replaceAll(',', ''), 10)
  if (Number.isNaN(value) || value < 0) {
    throw new Error(`Invalid contribution total: ${number}`)
  }

  return value
}

const validateContributionTotal = (total, { min = 0, max = Infinity } = {}) => {
  if (total < min || total > max) {
    throw new Error(`Contribution total out of range: ${total}`)
  }
}

const run = async () => {
  console.log('Starting extension health check...')

  const pathToExtension = path.join(process.cwd(), 'dist')
  console.log('Extension path:', pathToExtension)
  await checkPermissions(pathToExtension)

  const browser = await puppeteer.launch({
    executablePath: await chromePath(),
    headless: true,
    pipe: true,
    args: [
      `--disable-extensions-except=${pathToExtension}`,
      `--load-extension=${pathToExtension}`,
      '--disable-logging',
      '--log-level=3',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage'
    ]
  })

  let page
  try {
    page = await browser.newPage()
    page.setDefaultTimeout(10_000)
    await page.emulateMediaFeatures([
      { name: 'prefers-reduced-motion', value: 'reduce' }
    ])

    page.on('console', (message) => console.log('PAGE LOG:', message.text()))
    page.on('pageerror', (error) => console.log('PAGE ERROR:', error.message))

    await page.setViewport({ width: 1280, height: 1024 })

    const profiles = [
      {
        url: 'https://github.com/dork',
        expectedBestDay: 'No activity found',
        totalRange: { min: 0, max: 0 }
      },
      {
        url: 'https://github.com/jasonlong',
        owner: true,
        expectedBestDay: 'has-activity',
        totalRange: { min: 1 }
      }
    ]

    for (const profile of profiles) {
      console.log(`Navigating to GitHub profile: ${profile.url}`)
      if (profile.owner) {
        // Simulate the owner-only menu before the content script mounts.
        await page.evaluateOnNewDocument(() => {
          const observer = new MutationObserver(() => {
            const heading = document.querySelector(
              '#js-contribution-activity-description'
            )
            if (!heading) return
            observer.disconnect()
            const settings = document.createElement('button')
            settings.id = 'owner-settings'
            settings.textContent = 'Contribution settings'
            settings.style.float = 'right'
            heading.before(settings)
          })
          observer.observe(document, { childList: true, subtree: true })
        })
      }
      await page.goto(profile.url, {
        waitUntil: 'networkidle2',
        timeout: 30_000
      })

      console.log('Waiting for extension to inject UI...')
      await page.waitForSelector('#isometric-contributions', {
        visible: true,
        timeout: 10_000
      })

      await page.waitForSelector('.js-calendar-graph', { visible: true })
      if (await page.$('[data-ic-option]')) {
        throw new Error('Unexpected 2D/3D view switcher')
      }
      await page.waitForSelector('.ic-readout strong', { visible: true })
      const matchesHeading = await page.evaluate(() => {
        const heading = document.querySelector(
          '#js-contribution-activity-description'
        )
        const readout = document.querySelector('.ic-readout')
        const text = (el) => el.textContent.trim().replace(/\s+/g, ' ')
        return (
          heading &&
          text(heading) === text(readout) &&
          getComputedStyle(heading).position === 'absolute'
        )
      })
      if (!matchesHeading) {
        throw new Error('Expected GitHub’s contribution heading in the toolbar')
      }

      if (profile.owner) {
        const layout = await page.evaluate(() => {
          const chart = document.querySelector('.ic-contributions-wrapper')
          const count = chart
            .querySelector('.ic-readout')
            .getBoundingClientRect()
          const menu = document
            .querySelector('#owner-settings')
            .getBoundingClientRect()
          return {
            fullWidth: chart.offsetWidth === chart.parentElement.clientWidth,
            below: menu.top >= count.bottom,
            aligned: menu.left === count.left
          }
        })
        assert.ok(layout.fullWidth, 'Settings narrowed the chart')
        assert.ok(
          layout.below && layout.aligned,
          'Expected settings below the count'
        )
      }

      console.log('Checking canvas is rendered...')
      const canvasDrawn = await page.evaluate(() => {
        const canvas = document.querySelector('#isometric-contributions')
        if (!canvas) return { exists: false }
        const ctx = canvas.getContext('2d')
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
        let nonTransparentPixels = 0
        for (let i = 3; i < imageData.data.length; i += 4) {
          if (imageData.data[i] > 0) nonTransparentPixels++
        }

        return {
          exists: true,
          width: canvas.width,
          height: canvas.height,
          nonTransparentPixels
        }
      })

      if (!canvasDrawn.exists) {
        throw new Error('Canvas element #isometric-contributions not found')
      }

      if (canvasDrawn.nonTransparentPixels === 0) {
        throw new Error('Canvas exists but nothing was drawn on it')
      }

      console.log(
        `Canvas rendered: ${canvasDrawn.width}x${canvasDrawn.height} with ${canvasDrawn.nonTransparentPixels.toLocaleString()} drawn pixels`
      )

      console.log('Checking contribution data...')
      const contribTotal = await page.$eval(
        '#ic-total-count',
        (element) => element.textContent
      )

      const validatedTotal = validateNumberIsNonNegative(
        contribTotal.toString()
      )
      validateContributionTotal(validatedTotal, profile.totalRange)

      const bestDayText = await page.$eval(
        '#ic-best-date',
        (element) => element.textContent
      )
      if (
        profile.expectedBestDay !== 'has-activity' &&
        bestDayText !== profile.expectedBestDay
      ) {
        throw new Error(
          `Expected "${profile.expectedBestDay}", got "${bestDayText}"`
        )
      }
      if (
        profile.expectedBestDay === 'has-activity' &&
        bestDayText === 'No activity found'
      ) {
        throw new Error('Expected an activity date for Best day')
      }

      if (profile.expectedBestDay === 'has-activity') {
        await checkLinkedDays(page)
        await checkControls(page)
      }
      console.log('Extension working correctly!')
      console.log('Contribution total:', validatedTotal.toLocaleString())
    }
  } catch (error) {
    console.error('Extension check failed:', error.message)

    try {
      await page.screenshot({ path: 'error-screenshot.png', fullPage: true })
      console.log('Error screenshot saved to error-screenshot.png')
    } catch {
      console.log('Could not capture screenshot')
    }

    throw error
  } finally {
    await browser.close()
  }
}

run()
