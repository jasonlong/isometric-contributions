// =============================================================================
// Pure utility functions
// =============================================================================

/**
 * Round a number to a specified precision.
 * @param {number} number - The number to round
 * @param {number} precision - Number of decimal places
 * @returns {number} Rounded number
 */
export const precisionRound = (number, precision) => {
  const factor = 10 ** precision
  return Math.round(number * factor) / factor
}

/**
 * Convert an RGB string to hex format.
 * @param {string} rgb - RGB string like "rgb(255, 128, 0)" or "rgb(255 128 0)"
 * @returns {string} Hex string without # prefix, e.g., "ff8000"
 */
export const rgbToHex = (rgb) => {
  const separator = rgb.includes(',') ? ',' : ' '
  return rgb
    .slice(4, -1)
    .split(separator)
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Calculate the difference in days between two dates.
 * @param {Date|null} date1 - First date
 * @param {Date|null} date2 - Second date
 * @returns {number|null} Number of days between the dates, or null if either date is null
 */
export const datesDayDifference = (date1, date2) => {
  let diffDays = null

  if (date1 && date2) {
    const timeDiff = Math.abs(date2.getTime() - date1.getTime())
    diffDays = Math.ceil(timeDiff / (1000 * 3600 * 24))
  }

  return diffDays
}

/**
 * Check if two dates represent the same calendar day.
 * @param {Date} d1 - First date
 * @param {Date} d2 - Second date
 * @returns {boolean} True if both dates are the same day
 */
export const sameDay = (d1, d2) =>
  d1.toISOString().slice(0, 10) === d2.toISOString().slice(0, 10)

/**
 * Parse contribution count from GitHub tooltip text.
 * Handles formats like:
 * - "No contributions on January 9th"
 * - "1 contribution on January 10th."
 * - "2 contributions on August 31st."
 * - "100+ contributions on November 12th." (a lower bound)
 * @param {string} text - The tooltip text content
 * @returns {number} The contribution count (0 if no match or "No contributions")
 */
export const getContributionCount = (text) => {
  const contributionMatches = text.match(/([\d,]+|No)\+? contributions? on/)
  if (!contributionMatches) {
    return 0
  }

  return contributionMatches[1] === 'No'
    ? 0
    : Number(contributionMatches[1].replaceAll(',', ''))
}

/**
 * Calculate streak statistics from an array of daily contribution data.
 * @param {Array<{date: Date, count: number}>} days - Array of day objects sorted by date ascending
 * @returns {{
 *   yearTotal: number,
 *   maxCount: number,
 *   bestDay: Date|null,
 *   streakLongest: number,
 *   longestStreakStart: Date|null,
 *   longestStreakEnd: Date|null,
 *   streakCurrent: number,
 *   currentStreakStart: Date|null,
 *   currentStreakEnd: Date|null
 * }}
 */
export const calculateStreaks = (days) => {
  let yearTotal = 0
  let maxCount = 0
  let bestDay = null
  let streakLongest = 0
  let longestStreakStart = null
  let longestStreakEnd = null
  let temporaryStreak = 0
  let temporaryStreakStart = null

  for (const d of days) {
    const currentDayCount = d.count
    yearTotal += currentDayCount

    // Check for best day
    if (currentDayCount > maxCount) {
      bestDay = d.date
      maxCount = currentDayCount
    }

    // Check for longest streak
    if (currentDayCount > 0) {
      if (temporaryStreak === 0) {
        temporaryStreakStart = d.date
      }

      temporaryStreak++

      if (temporaryStreak >= streakLongest) {
        longestStreakStart = temporaryStreakStart
        longestStreakEnd = d.date
        streakLongest = temporaryStreak
      }
    } else {
      temporaryStreak = 0
      temporaryStreakStart = null
    }
  }

  // Calculate current streak (from most recent day backwards)
  let streakCurrent = 0
  let currentStreakStart = null
  let currentStreakEnd = null
  const today = new Date().toISOString().slice(0, 10)
  const reversedDays = [...days]
    .filter((day) => day.date.toISOString().slice(0, 10) <= today)
    .reverse()

  if (reversedDays.length > 0) {
    currentStreakEnd = reversedDays[0].date

    for (let i = 0; i < reversedDays.length; i++) {
      const currentDayCount = reversedDays[i].count
      // If there's no activity today, continue on to yesterday
      if (i === 0 && currentDayCount === 0 && reversedDays.length > 1) {
        currentStreakEnd = reversedDays[1].date
        continue
      }

      if (currentDayCount > 0) {
        streakCurrent++
        currentStreakStart = reversedDays[i].date
      } else {
        break
      }
    }
  }

  return {
    yearTotal,
    maxCount,
    bestDay,
    streakLongest,
    longestStreakStart,
    longestStreakEnd,
    streakCurrent,
    currentStreakStart,
    currentStreakEnd
  }
}

// =============================================================================
// DOM-related functions (testable with jsdom)
// =============================================================================

/**
 * Get the fill color of an element as a hex string.
 * @param {Element} element - The DOM element
 * @param {Function} getComputedStyleFn - The getComputedStyle function (for testing)
 * @returns {string} Hex color string without # prefix
 */
export const getElementColor = (
  element,
  getComputedStyleFn = globalThis.getComputedStyle
) => {
  return rgbToHex(getComputedStyleFn(element).getPropertyValue('fill'))
}

/**
 * Parse contribution data from GitHub calendar DOM elements.
 * @param {NodeList|Array} dayElements - The calendar day TD elements
 * @param {NodeList|Array} tooltipElements - The tooltip elements
 * @param {Function} [getColorFn] - Optional eager color lookup
 * @returns {Array<{date: Date, week: string, color: string, count: number}>}
 */
export const parseCalendarGraph = (
  dayElements,
  tooltipElements,
  getColorFn
) => {
  const tooltips = new Map(
    [...tooltipElements].map((t) => [t.id, t.textContent])
  )
  const data = [...dayElements].map((d) => {
    const tid = d.getAttribute('aria-labelledby')
    const text =
      tooltips.get(tid) || d.querySelector('.sr-only')?.textContent || ''
    return {
      date: new Date(d.dataset.date),
      week: d.dataset.ix,
      color: getColorFn?.(d),
      tid,
      count: getContributionCount(text)
    }
  })

  return data.sort((a, b) => a.date.getTime() - b.date.getTime())
}

export const parseContributionsHtml = (html) => {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  const dayElements = doc.querySelectorAll(
    'td.ContributionCalendar-day[data-date]'
  )
  const days = []

  for (const el of dayElements) {
    const dateStr = el.dataset.date
    if (!dateStr) continue

    const date = new Date(dateStr)
    if (Number.isNaN(date.getTime())) continue

    const level = Number.parseInt(el.dataset.level || '0', 10)
    let count = 0

    const tid = el.getAttribute('aria-labelledby')
    if (tid) {
      const tooltip = doc.getElementById(tid)
      if (tooltip) {
        count = getContributionCount(tooltip.textContent)
      }
    }

    if (count === 0 && level > 0) {
      const srSpan = el.querySelector('.sr-only')
      if (srSpan) {
        count = getContributionCount(srSpan.textContent)
      }
    }

    // Streaks need activity, even when an exact count is unavailable.
    if (count === 0 && level > 0) {
      count = 1
    }

    days.push({ date, count })
  }

  return days.sort((a, b) => a.date.getTime() - b.date.getTime())
}

// =============================================================================
// Markup generation functions
// =============================================================================

// Keep the icons and labels static. Insert all values as text.
export function generateContributionsMarkup(stats, { showWeek = true } = {}) {
  const section = document.createElement('section')
  section.className = 'ic-totals'
  section.innerHTML = `
    <div class="ic-stat-heading">
      <h3>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
          <path d="M8 1 14.25 4.5V11.5L8 15 1.75 11.5V4.5L8 1ZM2 4.65 8 8 14 4.65M8 8V15"/>
        </svg>
        Contributions
      </h3>
      <span class="color-fg-muted"></span>
    </div>
    <dl>
      <div>
        <dt>Total</dt>
        <dd class="ic-value" id="ic-total-count"></dd>
        <dd><span class="sr-only">Average </span></dd>
      </div>
      <div data-ic-metric="week">
        <dt>This week</dt>
        <dd class="ic-value"></dd>
        <dd></dd>
      </div>
      <div data-ic-metric="best">
        <dt>Best day</dt>
        <dd class="ic-value"></dd>
        <dd id="ic-best-date"></dd>
      </div>
    </dl>
  `
  section.querySelector('.color-fg-muted').textContent = stats.datesTotal
  const total = section.querySelector('#ic-total-count')
  total.textContent = stats.countTotal
  total.nextElementSibling.append(`${stats.averageCount} per day`)
  const week = section.querySelector('[data-ic-metric="week"]')
  if (showWeek) {
    week.querySelector('.ic-value').textContent = stats.weekCountTotal
    week.lastElementChild.textContent = stats.weekDatesTotal
  } else week.remove()
  const best = section.querySelector('#ic-best-date')
  best.textContent = stats.dateBest
  best.previousElementSibling.textContent = stats.maxCount
  return section
}

export function setStreakValue(element, count) {
  const unit = document.createElement('span')
  unit.textContent = count === 1 ? 'day' : 'days'
  element.replaceChildren(`${count} `, unit)
}

export function generateStreaksMarkup(stats, options = {}) {
  const { streakLongest, datesLongest, streakCurrent, datesCurrent } = stats
  const {
    showCurrent = true,
    loading = false,
    loadingLongest = loading,
    loadingCurrent = loading
  } = options
  const section = document.createElement('section')
  section.className = 'ic-streaks'
  section.innerHTML = `
    <div class="ic-stat-heading">
      <h3>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
          <path d="M8 15a5.5 5.5 0 0 1-5.5-5.5c0-1.4.5-2.6 1.4-3.8.1 1.5.8 2.4 1.7 2.9C5 5.5 8.6 4 8 1c3 1.9 5.5 5.1 5.5 8.5A5.5 5.5 0 0 1 8 15Z"/>
          <path d="M6 13c0-1.2 1.3-2 2.2-3.5C9.4 10.7 10 12 10 13a2 2 0 1 1-4 0Z"/>
        </svg>
        Streaks
      </h3>
    </div>
    <dl></dl>
  `
  const list = section.querySelector('dl')
  function streak(key, label, count, dates, pending) {
    const item = document.createElement('div')
    item.dataset.icMetric = key
    const title = document.createElement('dt')
    title.textContent = label
    const value = document.createElement('dd')
    value.className = 'ic-value'
    value.id = `ic-streak-${key}-count`
    if (pending) value.textContent = '…'
    else setStreakValue(value, count)
    const range = document.createElement('dd')
    range.id = `ic-streak-${key}-dates`
    range.textContent = pending ? 'Loading…' : dates
    item.append(title, value, range)
    list.append(item)
  }
  streak('longest', 'Longest', streakLongest, datesLongest, loadingLongest)
  if (showCurrent)
    streak('current', 'Current', streakCurrent, datesCurrent, loadingCurrent)
  return section
}
