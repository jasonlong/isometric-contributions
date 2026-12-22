/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchExtendedStreakData } from './history.js'

vi.mock('./history.js', () => ({ fetchExtendedStreakData: vi.fn() }))

const day = (date, count = 1) => ({ date: new Date(date), count })
const showCalendar = (days) => {
  document.body.innerHTML = `
    <div class="vcard-names-container"></div>
    <main><section class="js-yearly-contributions">
      <h2>Contributions</h2><div><div class="js-calendar-graph">
        <table class="js-calendar-graph-table"><tbody><tr>${days
          .map(
            (d, i) =>
              `<td class="ContributionCalendar-day" data-date="${d.date.toISOString().slice(0, 10)}" data-ix="0" aria-labelledby="tip-${i}" style="fill: rgb(0, 128, 0)"></td>`
          )
          .join('')}</tr></tbody></table>
        ${days.map((d, i) => `<tool-tip id="tip-${i}">${d.count} contributions on a day</tool-tip>`).join('')}
      </div></div>
    </section></main>`
}

let onNavigate

beforeEach(() => {
  vi.resetModules()
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (name, listener) => {
      if (name === 'turbo:load') onNavigate = listener
    }
  )
  vi.stubGlobal('matchMedia', () => ({ addEventListener() {} }))
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: vi.fn()
  })
  window.history.replaceState(null, '', '/old-profile')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

it('ends at the current UTC date, including both endpoints in the average', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-22T14:00:00Z'))
  showCalendar([
    day('2026-12-21', 0),
    day('2026-12-22', 12),
    day('2026-12-23', 0)
  ])
  await import('./iso.js')
  const range = document.querySelector('.ic-totals .ic-stat-heading span')
  expect(range.textContent).toMatch(/Dec 21\s*–\s*22, 2026/)
  expect(document.querySelector('.ic-totals').textContent).toContain(
    '6 per day'
  )
  document.querySelector('[data-ic-metric="week"]').focus()
  expect(document.querySelectorAll('.ic-in-range')).toHaveLength(2)
})

it('has a finite average even on a single day with a missing tooltip', async () => {
  showCalendar([day('2024-01-01', 0)])
  document.querySelector('tool-tip').remove()
  await import('./iso.js')
  expect(document.querySelector('#ic-total-count').textContent).toBe('0')
  expect(document.querySelector('.ic-totals').textContent).toContain(
    '0 per day'
  )
})

it('hands a focused metric over to calendar hover and clears it on a header', async () => {
  showCalendar([day('2024-01-01', 0), day('2024-01-02', 4)])
  await import('./iso.js')
  const calendar = document.querySelector('.js-calendar-graph')
  const metric = document.querySelector('[data-ic-metric="best"]')
  metric.focus()
  expect(calendar.querySelector('.ic-in-range')).toBeTruthy()
  const over = (el) =>
    el.dispatchEvent(new Event('pointerover', { bubbles: true }))
  over(calendar.querySelector('td'))
  expect(calendar.querySelector('.ic-in-range')).toBeNull()
  await vi.waitFor(() =>
    expect(calendar.querySelector('.ic-highlight')).toBeTruthy()
  )
  over(calendar.querySelector('table'))
  await vi.waitFor(() =>
    expect(calendar.querySelector('.ic-highlight')).toBeNull()
  )
})

it.each(['another profile', 'another year on the same profile'])(
  'ignores a delayed historical response after navigating to %s',
  async (destination) => {
    const oldDays = [day('2024-01-01'), day('2024-01-02')]
    showCalendar(oldDays)
    let resolveOld
    let resolveNew
    fetchExtendedStreakData
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOld = resolve
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveNew = resolve
          })
      )

    await import('./iso.js')
    await vi.waitFor(() =>
      expect(fetchExtendedStreakData).toHaveBeenCalledTimes(1)
    )
    const oldSignal = fetchExtendedStreakData.mock.calls[0][3]
    window.history.replaceState(
      null,
      '',
      destination === 'another profile'
        ? '/new-profile'
        : '/old-profile?tab=overview&from=2023-01-01'
    )
    const newDays = [day('2023-01-01')]
    showCalendar(newDays)
    onNavigate()
    expect(oldSignal.aborted).toBe(true)
    expect(fetchExtendedStreakData).toHaveBeenCalledTimes(2)

    resolveNew(newDays)
    await vi.waitFor(() =>
      expect(
        document.getElementById('ic-streak-longest-count').textContent
      ).toBe('1 day')
    )
    resolveOld([day('2023-12-31'), ...oldDays])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.getElementById('ic-streak-longest-count').textContent).toBe(
      '1 day'
    )
    expect(document.getElementById('ic-streak-longest-dates').textContent).toBe(
      'Jan 1'
    )
  }
)

const boundaryCalendar = (firstDayActive = true) =>
  Array.from({ length: 20 }, (_, i) =>
    day(
      `2024-01-${String(i + 1).padStart(2, '0')}`,
      (i < 5 && (i > 0 || firstDayActive)) || i >= 10 ? 1 : 0
    )
  )

it('extends a shorter boundary streak that can exceed the visible longest', async () => {
  const current = boundaryCalendar()
  const historical = Array.from({ length: 100 }, (_, i) => ({
    date: new Date(Date.UTC(2023, 8, 23 + i)),
    count: 1
  }))
  showCalendar(current)
  fetchExtendedStreakData.mockResolvedValueOnce([...historical, ...current])
  await import('./iso.js')
  await vi.waitFor(() =>
    expect(document.getElementById('ic-streak-longest-count').textContent).toBe(
      '105 days'
    )
  )
  expect(fetchExtendedStreakData).toHaveBeenCalledTimes(1)
  expect(document.getElementById('ic-streak-current-count').textContent).toBe(
    '10 days'
  )
  document.querySelector('[data-ic-metric="longest"]').focus()
  const visible = document.querySelectorAll('.ic-in-range')
  expect(visible).toHaveLength(5)
  expect(visible[4].dataset.date).toBe('2024-01-05')
  document.querySelector('[data-ic-metric="current"]').focus()
  expect(document.querySelectorAll('.ic-in-range')).toHaveLength(10)
})

it('previews stats on hover and focus without changing the flattened view', async () => {
  const sample = boundaryCalendar(false)
  sample[3].count = 42
  showCalendar(sample)
  const cells = [...document.querySelectorAll('td')]
  for (const cell of cells.slice(-2)) cell.dataset.ix = '1'
  await import('./iso.js')
  const metric = (name) => document.querySelector(`[data-ic-metric="${name}"]`)
  const marked = () =>
    cells.filter((cell) => cell.classList.contains('ic-in-range'))
  const flat = document.querySelector('.ic-flat')
  flat.click()
  const total = document.getElementById('ic-total-count').parentElement
  expect(total.tabIndex).toBe(-1)
  total.dispatchEvent(new Event('pointerenter'))
  expect(marked()).toHaveLength(0)
  metric('best').dispatchEvent(new Event('pointerenter'))
  expect(marked()).toEqual([cells[3]])
  metric('best').dispatchEvent(new Event('pointerleave'))
  expect(marked()).toHaveLength(0)
  metric('week').focus()
  expect(marked()).toEqual(cells.slice(-2))
  metric('best').focus()
  expect(marked()).toEqual([cells[3]])
  metric('best').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(marked()).toHaveLength(0)
  await vi.waitFor(() => expect(flat.getAttribute('aria-pressed')).toBe('true'))
})

it('skips historical requests when the first visible day is inactive', async () => {
  showCalendar(boundaryCalendar(false))
  await import('./iso.js')
  await vi.waitFor(() =>
    expect(document.getElementById('ic-streak-longest-count').textContent).toBe(
      '10 days'
    )
  )
  expect(fetchExtendedStreakData).not.toHaveBeenCalled()
})

it('shows both graphs despite an old view preference and links their days', async () => {
  localStorage.setItem('toggleSetting', 'squares')
  showCalendar(boundaryCalendar(false))
  const lookup = (selector) => document.querySelector(selector)
  const key = (target, name) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true })
    )
  try {
    const heading = lookup('h2')
    heading.id = 'js-contribution-activity-description'
    heading.textContent = '  1,234  contributions\n  in the last year  '
    await import('./iso.js')
    expect(lookup('.ic-contributions-wrapper').nextElementSibling).toBe(
      lookup('.js-calendar-graph')
    )
    expect(lookup('[data-ic-option]')).toBeNull()
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledTimes(1)
    const canvas = lookup('#isometric-contributions')
    const readout = lookup('.ic-readout')
    const first = lookup('td[data-date]')
    await vi.waitFor(() =>
      expect(readout.textContent).toContain(
        '1,234 contributions in the last year'
      )
    )
    first.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await vi.waitFor(() =>
      expect(readout.textContent).toContain(
        '0 contributions on Mon, Jan 1, 2024'
      )
    )
    expect(readout.style.getPropertyValue('--ic-day')).toBe('#008000')
    expect(readout.querySelector('time').dateTime).toBe('2024-01-01')
    key(document.body, 'ArrowRight')
    key(canvas, 'ArrowDown')
    await vi.waitFor(() =>
      expect(readout.textContent).toContain(
        '1 contribution on Tue, Jan 2, 2024'
      )
    )
    expect(lookup('.ic-highlight').dataset.date).toBe('2024-01-02')
    first.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await vi.waitFor(() => expect(lookup('.ic-highlight')).toBe(first))
    key(canvas, 'ArrowRight')
    await vi.waitFor(() =>
      expect(lookup('.ic-highlight').dataset.date).toBe('2024-01-08')
    )
    key(canvas, 'Escape')
    await vi.waitFor(() =>
      expect(readout.textContent.trim()).toBe(
        '1,234 contributions in the last year'
      )
    )
    expect(readout.querySelector('time')).toBeNull()
    expect(readout.style.getPropertyValue('--ic-day')).toBe('')
    first.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await vi.waitFor(() => expect(lookup('.ic-highlight')).toBe(first))
    onNavigate()
    expect(lookup('.ic-highlight')).toBeNull()
    expect(document.querySelectorAll('#isometric-contributions')).toHaveLength(
      1
    )
  } finally {
    localStorage.removeItem('toggleSetting')
  }
})

it('uses the selected year in the summary and restores it after a hover', async () => {
  showCalendar(boundaryCalendar(false))
  const heading = document.querySelector('h2')
  heading.id = 'js-contribution-activity-description'
  heading.textContent = '14 contributions in 2024'
  await import('./iso.js')
  const readout = document.querySelector('.ic-readout')
  const calendar = document.querySelector('.js-calendar-graph')
  calendar
    .querySelector('td')
    .dispatchEvent(new Event('pointerover', { bubbles: true }))
  await vi.waitFor(() => expect(readout.querySelector('time')).toBeTruthy())
  calendar.dispatchEvent(new Event('pointerleave'))
  await vi.waitFor(() =>
    expect(readout.textContent.trim()).toBe('14 contributions in 2024')
  )
})
