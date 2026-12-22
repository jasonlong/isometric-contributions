import path from 'node:path'
import { Parcel } from '@parcel/core'
import puppeteer from 'puppeteer'
import { chromePath } from './chrome-path.js'

const distDir = path.resolve('artifacts/dev-chrome')
const profile = 'https://github.com/jasonlong'
const parcel = new Parcel({
  entries: 'src/manifest.json',
  defaultConfig: '@parcel/config-webextension',
  defaultTargetOptions: { distDir, sourceMaps: false },
  shouldAutoInstall: false
})

const browser = await puppeteer.launch({
  executablePath: await chromePath(),
  headless: false,
  defaultViewport: null,
  pipe: true,
  enableExtensions: true,
  args: ['--window-size=1300,960']
})
const [page] = await browser.pages()

async function refresh() {
  // Loading the same unpacked path updates the extension in place. Existing
  // documents keep their old content scripts until the page is reloaded.
  await browser.installExtension(distDir)
  if (page.url() === 'about:blank') {
    await page.goto(profile, { waitUntil: 'domcontentloaded' })
  } else if (/^https:\/\/github\.com\/[\w-]+\/?(?:[?#]|$)/.test(page.url())) {
    await page.reload({ waitUntil: 'domcontentloaded' })
  } else {
    console.log('Extension updated. Skipped refresh outside the profile.')
    return
  }

  const stamp = new Date().toTimeString().slice(0, 8)
  await page.evaluate((time) => {
    document.title = `[IC dev ${time}] ${document.title}`
  }, stamp)
  const graph = await page.waitForSelector('.ic-contributions-wrapper', {
    timeout: 8000
  })
  await graph.evaluate((el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
  )
  console.log('Preview ready', await page.title())
}

// When saves overlap, wait for navigation and load only the latest build.
let pending = Promise.resolve()
let revision = 0
const watcher = await parcel.watch((error, event) => {
  if (error) return console.error(error)
  if (event.type === 'buildFailure') {
    for (const diagnostic of event.diagnostics)
      console.error(diagnostic.message)
    return
  }
  const build = ++revision
  pending = pending
    .then(() => (build === revision ? refresh() : undefined))
    .catch((err) => console.error(err.message))
})
page.once('close', async () => {
  if (!browser.connected) return
  if ((await browser.pages()).length) await browser.disconnect()
  else await browser.close()
})
browser.once('disconnected', () => watcher.unsubscribe())
