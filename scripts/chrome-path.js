import { existsSync, globSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer'

export async function chromePath() {
  const executable = await puppeteer.executablePath()
  if (existsSync(executable) || process.env.PUPPETEER_EXECUTABLE_PATH)
    return executable

  // On macOS, reuse Chrome for Testing if Playwright already downloaded it.
  if (process.platform === 'darwin') {
    const matches = globSync(
      path.join(
        homedir(),
        'Library/Caches/ms-playwright/chromium-*/chrome-mac-*/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
      )
    )
    if (matches.length)
      return matches
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        .at(-1)
  }
  throw new Error(
    'Run npx puppeteer browsers install chrome or set PUPPETEER_EXECUTABLE_PATH.'
  )
}
