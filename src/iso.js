import { mountChart } from './chart.js'
import { fetchExtendedStreakData } from './history.js'
import {
  calculateStreaks,
  datesDayDifference,
  generateContributionsMarkup,
  generateStreaksMarkup,
  parseCalendarGraph,
  precisionRound,
  sameDay,
  setStreakValue
} from './utils.js'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC'
})
const fullDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
})
const formatStreakDates = (start, end, streakLength) => {
  const formatter = streakLength > 365 ? fullDateFormat : dateFormat
  return formatter.formatRange(start, end)
}

let days
let chart
let calendarGraph
let restoreSettings
let yearTotal = 0
let weekTotal = 0
let averageCount = 0
let maxCount = 0
let countTotal = 0
let weekCountTotal = 0
let streakLongest = 0
let streakCurrent = 0
let longestStreakLoading = false
let currentStreakLoading = false
let bestDay = null
let firstDay = null
let lastDay = null
let datesTotal = null
let weekStartDay = null
let weekDatesTotal = null
let datesLongest = null
let datesCurrent = null
let dateBest = null
let chartGeneration = 0
let historyRequest = null

const cancelHistoryRequest = () => {
  chartGeneration++
  historyRequest?.abort()
  historyRequest = null
}

const resetValues = () => {
  cancelHistoryRequest()
  yearTotal = 0
  averageCount = 0
  maxCount = 0
  streakLongest = 0
  streakCurrent = 0
  longestStreakLoading = false
  currentStreakLoading = false
  weekTotal = 0
  bestDay = null
  firstDay = null
  lastDay = null
  datesLongest = null
  datesCurrent = null
  weekStartDay = null
}

const getProfileUsername = () => {
  const pathParts = window.location.pathname.split('/').filter(Boolean)
  return pathParts.length >= 1 ? pathParts[0] : null
}

function linkStreaks(stats) {
  if (!longestStreakLoading && stats.longestStreakStart)
    chart.setMetric(
      'longest',
      ({ date }) =>
        date >= stats.longestStreakStart && date <= stats.longestStreakEnd
    )
  if (!currentStreakLoading && stats.currentStreakStart)
    chart.setMetric(
      'current',
      ({ date }) =>
        date >= stats.currentStreakStart && date <= stats.currentStreakEnd
    )
}

const extendStreakDataAndUpdate = async () => {
  if (!longestStreakLoading && !currentStreakLoading) return

  const username = getProfileUsername()
  const generation = chartGeneration
  const sourceDays = days
  const wrapper = document.querySelector('.ic-contributions-wrapper')
  const controller = new AbortController()
  historyRequest = controller
  let extendedDays = days

  try {
    if (username) {
      extendedDays = await fetchExtendedStreakData(
        username,
        sourceDays,
        10,
        controller.signal
      )
    }
  } catch {
    // Keep the visible calendar on failure.
  }

  if (
    controller.signal.aborted ||
    generation !== chartGeneration ||
    sourceDays !== days ||
    username !== getProfileUsername() ||
    !wrapper?.isConnected
  ) {
    return
  }
  historyRequest = null

  const extendedStats = calculateStreaks(extendedDays)
  streakLongest = extendedStats.streakLongest
  streakCurrent = extendedStats.streakCurrent
  longestStreakLoading = false
  currentStreakLoading = false

  datesLongest =
    streakLongest > 0 && extendedStats.longestStreakStart
      ? formatStreakDates(
          extendedStats.longestStreakStart,
          extendedStats.longestStreakEnd,
          streakLongest
        )
      : 'No longest streak'
  datesCurrent =
    streakCurrent > 0 && extendedStats.currentStreakStart
      ? formatStreakDates(
          extendedStats.currentStreakStart,
          extendedStats.currentStreakEnd,
          streakCurrent
        )
      : 'No current streak'

  const longestCountEl = document.getElementById('ic-streak-longest-count')
  const longestDatesEl = document.getElementById('ic-streak-longest-dates')
  const currentCountEl = document.getElementById('ic-streak-current-count')
  const currentDatesEl = document.getElementById('ic-streak-current-dates')

  if (longestCountEl) setStreakValue(longestCountEl, streakLongest)
  if (longestDatesEl) longestDatesEl.textContent = datesLongest
  if (currentCountEl) setStreakValue(currentCountEl, streakCurrent)
  if (currentDatesEl) currentDatesEl.textContent = datesCurrent
  linkStreaks(extendedStats)
}

const loadStats = () => {
  const dayElements = calendarGraph.querySelectorAll(
    '.js-calendar-graph-table tbody td.ContributionCalendar-day[data-date]'
  )
  const tooltipElements = calendarGraph.querySelectorAll('tool-tip')

  days = parseCalendarGraph(dayElements, tooltipElements)
  // GitHub pads the selected current year with empty future dates.
  const today = new Date()
  const todayIndex = days.findIndex((d) => sameDay(d.date, today))
  if (todayIndex !== -1) days.length = todayIndex + 1
  const currentWeekDays = days.filter((d) => d.week === days.at(-1).week)

  firstDay = days[0].date
  lastDay = days.at(-1).date

  // Calculate streaks using pure function
  const stats = calculateStreaks(days)
  yearTotal = stats.yearTotal
  maxCount = stats.maxCount
  bestDay = stats.bestDay
  streakLongest = stats.streakLongest
  streakCurrent = stats.streakCurrent

  const firstDate = firstDay.toISOString().slice(0, 10)
  const canFetchHistoricalData = Boolean(getProfileUsername())
  longestStreakLoading = canFetchHistoricalData && days[0].count > 0
  currentStreakLoading =
    canFetchHistoricalData &&
    stats.currentStreakStart?.toISOString().slice(0, 10) === firstDate

  // Week total
  weekStartDay = currentWeekDays[0].date
  for (const d of currentWeekDays) {
    weekTotal += d.count
  }

  // Format current streak dates
  if (streakCurrent > 0) {
    datesCurrent = formatStreakDates(
      stats.currentStreakStart,
      stats.currentStreakEnd,
      streakCurrent
    )
  } else {
    datesCurrent = 'No current streak'
  }

  // Year total
  countTotal = yearTotal.toLocaleString()
  datesTotal = fullDateFormat.formatRange(firstDay, lastDay)

  // Average contributions per day
  const calendarDays = datesDayDifference(firstDay, lastDay) + 1
  averageCount = precisionRound(yearTotal / calendarDays, 2)

  // Best day
  dateBest = bestDay ? dateFormat.format(bestDay) : 'No activity found'

  // Longest streak
  if (streakLongest > 0) {
    datesLongest = formatStreakDates(
      stats.longestStreakStart,
      stats.longestStreakEnd,
      streakLongest
    )
  } else {
    datesLongest = 'No longest streak'
  }

  // Week total
  weekCountTotal = weekTotal.toLocaleString()
  weekDatesTotal = dateFormat.formatRange(weekStartDay, lastDay)
  return stats
}

const renderStats = (wrapper, summary) => {
  const viewingYear = /in \d{4}/.test(summary)

  const contributionsStats = {
    countTotal,
    datesTotal,
    weekCountTotal,
    weekDatesTotal,
    maxCount,
    dateBest,
    averageCount
  }

  const streaksStats = {
    streakLongest,
    datesLongest,
    streakCurrent,
    datesCurrent
  }

  const topMarkup = generateContributionsMarkup(contributionsStats, {
    showWeek: !viewingYear
  })
  const bottomMarkup = generateStreaksMarkup(streaksStats, {
    showCurrent: !viewingYear,
    loadingLongest: longestStreakLoading,
    loadingCurrent: currentStreakLoading
  })

  const stats = document.createElement('div')
  stats.className = 'ic-stats'
  stats.append(topMarkup, bottomMarkup)
  wrapper.append(stats)
}

const generateIsometricChart = () => {
  resetValues()
  const stats = loadStats()
  const wrapper = document.createElement('div')
  wrapper.className = 'ic-contributions-wrapper position-relative'
  calendarGraph.before(wrapper)
  const heading = calendarGraph
    .closest('.js-yearly-contributions')
    .querySelector('#js-contribution-activity-description')
  const summary =
    heading?.textContent.trim().replace(/\s+/g, ' ') ||
    `${countTotal} contribution${yearTotal === 1 ? '' : 's'}`
  renderStats(wrapper, summary)
  chart = mountChart(wrapper, calendarGraph, days, maxCount, summary)
  // Keep GitHub's original owner menu and its event handlers.
  const settings = heading?.previousElementSibling
  if (settings && getComputedStyle(settings).float === 'right') {
    const marker = document.createComment('Contribution settings')
    settings.before(marker)
    wrapper.querySelector('.ic-summary').append(settings)
    restoreSettings = () => marker.replaceWith(settings)
  }
  chart.setMetric('week', (day) => day.week === days.at(-1).week)
  chart.setMetric('best', (day) => day.date === bestDay)
  linkStreaks(stats)

  extendStreakDataAndUpdate()
}

;(() => {
  let observer
  const clearChart = () => {
    cancelHistoryRequest()
    restoreSettings?.()
    restoreSettings = null
    chart?.destroy()
    chart = null
    calendarGraph = null
    document.querySelector('.ic-contributions-wrapper')?.remove()
  }

  const initIfReady = () => {
    if (
      calendarGraph?.isConnected &&
      document.querySelector('.ic-contributions-wrapper')
    )
      return
    if (chart) clearChart()
    const graph = document.querySelector(
      '.js-yearly-contributions .js-calendar-graph'
    )
    if (
      !graph?.querySelector(
        '.js-calendar-graph-table tbody td.ContributionCalendar-day[data-date]'
      )
    )
      return
    calendarGraph = graph
    generateIsometricChart()
  }

  const setupObserver = () => {
    observer?.disconnect()
    clearChart()
    if (!document.querySelector('.vcard-names-container')) return
    initIfReady()
    observer = new MutationObserver(initIfReady)
    observer.observe(document.querySelector('main') || document.body, {
      childList: true,
      subtree: true
    })
  }

  const refresh = () => chart?.refresh()
  globalThis
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', refresh)
  new MutationObserver(refresh).observe(document.documentElement, {
    attributeFilter: ['data-color-mode', 'data-dark-theme', 'data-light-theme']
  })
  setupObserver()
  document.addEventListener('turbo:load', setupObserver)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh()
  })
})()
