import { createChart } from './renderer.js'
import { getElementColor, rgbToHex } from './utils.js'

const format = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC'
})
const defaults = {
  rotation: 45,
  elevation: 30,
  heightScale: 1,
  hovered: -1
}

function progress(now, { start, duration, smooth }) {
  const t = Math.min(1, Math.max(0, (now - start) / duration))
  return smooth ? t * t * (3 - 2 * t) : 1 - (1 - t) ** 3
}

function transition(from, to) {
  return { from, to, start: performance.now(), duration: 180 }
}

const controls = `
  <div class="ic-toolbar">
    <div class="ic-summary">
      <div class="ic-readout" role="status" aria-atomic="true">
        <strong></strong> <span class="color-fg-muted"></span>
      </div>
    </div>
    <div class="ic-actions d-flex flex-items-center gap-2">
      <label class="btn btn-sm ic-toggle" title="Make smaller days easier to see when a few days have very high counts">
        <input type="checkbox" class="ic-log">Log scale
      </label>
      <label class="btn btn-sm ic-toggle">
        <input type="checkbox" class="ic-flat">Flatten
      </label>
      <button type="button" class="btn btn-sm ic-reset" disabled>Reset</button>
    </div>
  </div>
  <div class="ic-scene">
    <canvas id="isometric-contributions" width="1000" height="580" tabindex="0"
        aria-label="3D contributions. Drag to rotate and tilt. Use left and right for weeks, up and down for days, Shift to flatten and Escape to clear."></canvas>
    <span class="ic-drag-hint color-fg-muted" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13 12.25C15.4 11.55 17 10.35 17 8.75c0-2.2-3.58-4-8-4s-8 1.8-8 4 3.58 4 8 4m-2.5-2.5 2.5 2.5-2.5 2.5"/>
      </svg>
      Drag to rotate
    </span>
  </div>
`

export function mountChart(wrapper, calendar, days, maxCount, summary = '') {
  wrapper.insertAdjacentHTML('afterbegin', controls)
  const find = (selector) => wrapper.querySelector(selector)
  const canvas = find('canvas')
  const hint = find('.ic-drag-hint')
  const readout = find('.ic-readout')
  const count = readout.querySelector('strong')
  const context = readout.querySelector('span')
  const date = document.createElement('time')
  const [summaryCount, period = ''] = summary.split(/ (?=in )/, 2)
  const log = find('.ic-log')
  const flat = find('.ic-flat')
  const reset = find('.ic-reset')
  const view = { ...defaults }
  const dates = new Map(
    days.map((d, i) => [d.date.toISOString().slice(0, 10), i])
  )
  const cells = []
  for (const cell of calendar.querySelectorAll('td[data-date]')) {
    const index = dates.get(cell.dataset.date)
    if (index !== undefined) cells[index] = cell
  }

  // Keep the first and last partial weeks aligned with the calendar.
  const columns = new Map()
  const logMax = Math.log1p(maxCount)
  const bars = days.map((day, index) => {
    if (!columns.has(day.week)) columns.set(day.week, columns.size)
    const value = day.count ?? 0
    // Both scales have the same floor and peak, keeping the camera fixed.
    const linear = 3 + Math.floor((100 * value) / (maxCount || 1))
    const logarithmic = 3 + 100 * (Math.log1p(value) / (logMax || 1))
    return {
      week: columns.get(day.week),
      // Preserve GitHub's five activity levels in blue on both graphs.
      strength: 0.4 + 0.15 * Number(cells[index]?.dataset.level ?? 4),
      weekday:
        cells[index]?.parentElement?.sectionRowIndex ?? day.date.getUTCDay(),
      height: linear,
      linear,
      logarithmic,
      color: 0
    }
  })
  const chart = createChart(canvas, bars)
  const metrics = new Map()
  let metric
  let drag = null
  let glide = null
  let pointer
  let touchSelection = false
  let frame = 0
  let lastCell
  let lastDay
  let shift = false
  let heightAnimation
  let logAnimation
  let logMix = 0
  let cameraReset
  const controller = new AbortController()
  const { signal } = controller
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const revealAt = 0.35
  const observer = globalThis.IntersectionObserver
    ? new IntersectionObserver(onVisibility, { threshold: [0, revealAt] })
    : null
  const targetHeight = () => heightAnimation?.to ?? view.heightScale
  const atStartingAngle = () =>
    Math.abs(view.rotation - defaults.rotation) < 1e-6 &&
    Math.abs(view.elevation - defaults.elevation) < 1e-6

  // A pending rise still targets full height, so Flatten and Shift can
  // override it even while only the edge of the chart is visible.
  function prepareRise() {
    if (!observer || reducedMotion.matches || targetHeight() === 0) return
    view.heightScale = 0
    heightAnimation = {
      from: 0,
      to: 1,
      start: null,
      duration: 650,
      smooth: true
    }
    schedule()
  }
  function onVisibility(entries) {
    if (signal.aborted) return
    for (const entry of entries) {
      if (!entry.isIntersecting) prepareRise()
      else if (
        entry.intersectionRatio >= revealAt &&
        heightAnimation?.start === null
      ) {
        heightAnimation.start = performance.now()
        schedule()
      }
    }
  }
  function setLogMix(mix) {
    logMix = mix
    for (const bar of bars)
      bar.height = bar.linear + (bar.logarithmic - bar.linear) * mix
  }
  function finishAnimations() {
    glide = null
    if (logAnimation) {
      setLogMix(logAnimation.to)
      logAnimation = null
    }
    if (cameraReset) {
      view.rotation = defaults.rotation
      view.elevation = defaults.elevation
      cameraReset = null
    }
    if (heightAnimation) {
      view.heightScale = heightAnimation.to
      heightAnimation = null
    }
  }
  reducedMotion.addEventListener(
    'change',
    () => {
      if (reducedMotion.matches) {
        finishAnimations()
        schedule()
      }
    },
    { signal }
  )

  function draw(now) {
    frame = 0
    if (signal.aborted) return
    if (glide) {
      const t = progress(now, glide)
      orbit(glide.rotation + t * glide.turn, glide.elevation + t * glide.tilt)
      if (t < 1) schedule()
      else glide = null
    }
    if (cameraReset) {
      const remaining = 1 - progress(now, cameraReset)
      view.rotation = defaults.rotation + cameraReset.rotation * remaining
      view.elevation = defaults.elevation + cameraReset.elevation * remaining
      if (remaining > 0) schedule()
      else cameraReset = null
    }
    if (heightAnimation && heightAnimation.start !== null) {
      const { from, to } = heightAnimation
      const t = progress(now, heightAnimation)
      view.heightScale = from + (to - from) * t
      if (t < 1) schedule()
      else heightAnimation = null
    }
    if (logAnimation) {
      const { from, to } = logAnimation
      const t = progress(now, logAnimation)
      setLogMix(from + (to - from) * t)
      if (t < 1) schedule()
      else logAnimation = null
    }
    if (hint.hidden && !cameraReset && atStartingAngle()) hint.hidden = false
    const selectedDays = metrics.get(metric)
    const display = selectedDays
      ? { ...view, hovered: -1, metric: selectedDays }
      : view
    if (chart.render(display, reducedMotion.matches ? null : now)) schedule()
    // The projected bars can move under a stationary mouse during an
    // animation. Pick against the newly rendered geometry once it settles.
    if (
      pointer &&
      !drag &&
      !glide &&
      !cameraReset &&
      !heightAnimation &&
      !logAnimation
    )
      hover(hit(pointer))
    const day = days[display.hovered]
    if (day !== lastDay) {
      if (day) {
        const total = day.count ?? 0
        count.textContent = `${total.toLocaleString()} contribution${total === 1 ? '' : 's'}`
        date.dateTime = day.date.toISOString().slice(0, 10)
        date.textContent = format.format(day.date)
        if (!date.parentNode) context.replaceChildren('on ', date)
        readout.style.setProperty(
          '--ic-day',
          `#${bars[display.hovered].color.toString(16).padStart(6, '0')}`
        )
      } else {
        readout.style.removeProperty('--ic-day')
        count.textContent = summaryCount
        context.textContent = period
      }
      lastDay = day
    }
    const cell = cells[display.hovered]
    if (lastCell !== cell) {
      lastCell?.classList.remove('ic-highlight')
      cell?.classList.add('ic-highlight')
      lastCell = cell
    }
  }
  function schedule() {
    // Use animation destinations so the entrance and reset don't enable Reset.
    const atDefault =
      !log.checked &&
      targetHeight() === defaults.heightScale &&
      (cameraReset != null || atStartingAngle())
    if (reset.disabled !== atDefault) reset.disabled = atDefault
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw)
  }
  function hover(index) {
    if (view.hovered === index) return
    view.hovered = index
    schedule()
  }
  function flatten(on) {
    flat.checked = on
    const to = on ? 0 : 1
    if (reducedMotion.matches) {
      heightAnimation = null
      view.heightScale = to
    } else heightAnimation = transition(view.heightScale, to)
    schedule()
  }
  function hit(e) {
    const rect = canvas.getBoundingClientRect()
    return chart.pick(
      ((e.clientX - rect.left) * canvas.width) / rect.width,
      ((e.clientY - rect.top) * canvas.height) / rect.height
    )
  }
  function point(e) {
    if (e.pointerType === 'touch') return
    showMetric()
    touchSelection = false
    pointer = { clientX: e.clientX, clientY: e.clientY }
    if (!glide) hover(hit(pointer))
  }
  function orbit(rotation, elevation) {
    view.rotation = ((rotation % 360) + 360) % 360
    view.elevation = Math.min(90, Math.max(8, elevation))
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return
    glide = null
    showMetric()
    if (e.pointerType === 'touch') {
      pointer = null
      const index = hit(e)
      hover(touchSelection && view.hovered === index ? -1 : index)
      touchSelection = view.hovered !== -1
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: e.timeStamp,
      scale: 300 / canvas.clientWidth
    }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (!drag) {
      point(e)
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    if (!drag.moved) {
      cameraReset = null
      drag.moved = true
      hint.hidden = true
      canvas.classList.add('ic-dragging')
      leave()
    }
    // Move the near edge with the pointer. Use the last motion to coast
    // briefly on release, independent of the display's frame rate.
    orbit(view.rotation - dx * drag.scale, view.elevation + dy * drag.scale)
    const elapsed = Math.max(8, e.timeStamp - drag.time)
    drag.vx = dx / elapsed
    drag.vy = dy / elapsed
    drag.time = e.timeStamp
    drag.x = e.clientX
    drag.y = e.clientY
    schedule()
  }
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return
    if (drag.moved && !reducedMotion.matches && e.timeStamp - drag.time < 60) {
      const speed = Math.hypot(drag.vx, drag.vy)
      if (speed > 0.25) {
        const travel = Math.min(9, (speed - 0.25) * 45 * drag.scale)
        glide = {
          rotation: view.rotation,
          elevation: view.elevation,
          turn: (-drag.vx / speed) * travel,
          tilt: (drag.vy / speed) * travel,
          start: performance.now(),
          duration: 160
        }
        schedule()
      }
    }
    drag = null
    canvas.classList.remove('ic-dragging')
    point(e)
  }
  canvas.onlostpointercapture = () => {
    if (!drag) return
    drag = null
    canvas.classList.remove('ic-dragging')
    leave()
  }
  function leave() {
    pointer = null
    touchSelection = false
    hover(-1)
  }
  canvas.onpointerleave = (e) => {
    if (e.pointerType !== 'touch') leave()
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (touchSelection && e.target !== canvas) leave()
    },
    { signal, capture: true }
  )
  canvas.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    glide = null
    const delta = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[
      e.key
    ]
    if (delta || e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      showMetric()
      pointer = null
      touchSelection = false
      const end = days.length - 1
      const start = view.hovered < 0 ? end : view.hovered
      const next = delta ? start + delta : e.key === 'Home' ? 0 : end
      hover(Math.max(0, Math.min(end, next)))
    } else if (e.key === 'Escape') leave()
    else if (e.key === 'Shift' && !e.repeat && targetHeight() > 0) {
      shift = true
      flatten(true)
    }
  }
  function releaseShift() {
    if (shift) flatten(false)
    shift = false
  }
  canvas.onkeyup = (e) => {
    if (e.key === 'Shift') releaseShift()
  }
  canvas.onblur = releaseShift
  flat.onchange = () => flatten(flat.checked)
  log.onchange = () => {
    const to = Number(log.checked)
    if (reducedMotion.matches) {
      logAnimation = null
      setLogMix(to)
    } else logAnimation = transition(logMix, to)
    schedule()
  }
  reset.onclick = () => {
    glide = null
    shift = false
    flat.checked = false
    log.checked = false
    // Take the short arc even when the return path crosses zero degrees.
    const rotation = ((view.rotation - defaults.rotation + 540) % 360) - 180
    const elevation = view.elevation - defaults.elevation
    const timing = { start: performance.now(), duration: 450, smooth: true }
    logAnimation = logMix ? { ...timing, from: logMix, to: 0 } : null
    cameraReset =
      rotation || elevation ? { ...timing, rotation, elevation } : null
    heightAnimation =
      view.heightScale === 1
        ? null
        : { ...timing, from: view.heightScale, to: 1 }
    if (reducedMotion.matches) finishAnimations()
    leave()
    schedule()
  }

  // Leave GitHub's own day tooltips, clicks and keyboard controls intact.
  function preview(e) {
    if (signal.aborted) return
    const i = dates.get(e.target.closest('td[data-date]')?.dataset.date)
    showMetric()
    pointer = null
    touchSelection = false
    hover(i ?? -1)
  }
  for (const event of ['pointerover', 'focusin'])
    calendar.addEventListener(event, preview, { signal })
  for (const event of ['pointerleave', 'focusout'])
    calendar.addEventListener(event, leave, { signal })

  function showMetric(next) {
    if (metric === next) return
    if (next) leave()
    metric?.classList.remove('ic-preview')
    for (const i of metrics.get(metric) ?? []) {
      cells[i]?.classList.remove('ic-in-range')
      cells[i]?.style.removeProperty('--ic-strength')
    }
    metric = next
    calendar.classList.toggle('ic-preview', !!metric)
    metric?.classList.add('ic-preview')
    const indices = metrics.get(metric)
    for (const i of indices ?? []) {
      cells[i]?.classList.add('ic-in-range')
      if (indices.size > 1)
        cells[i]?.style.setProperty('--ic-strength', bars[i].strength)
    }
    schedule()
  }
  for (const item of wrapper.querySelectorAll('[data-ic-metric]')) {
    const enter = () => {
      if (metrics.has(item)) showMetric(item)
    }
    const exit = () => {
      if (metric === item) showMetric()
    }
    item.addEventListener('pointerenter', enter, { signal })
    item.addEventListener('pointerleave', exit, { signal })
    item.addEventListener('focus', enter, { signal })
    item.addEventListener('blur', exit, { signal })
    item.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') exit()
      },
      { signal }
    )
  }

  function refresh() {
    if (signal.aborted) return
    const style = getComputedStyle(canvas)
    view.accent = Number.parseInt(rgbToHex(style.color), 16) || 0x0969da
    view.inactiveAlpha = style.colorScheme === 'dark' ? 112 : 48
    cells.forEach((cell, i) => {
      bars[i].color = Number.parseInt(getElementColor(cell), 16)
    })
    lastDay = null
    schedule()
  }
  prepareRise()
  observer?.observe(canvas)
  refresh()
  return {
    refresh,
    setMetric(name, matches) {
      const item = find(`[data-ic-metric="${name}"]`)
      if (!item) return
      const indices = new Set()
      days.forEach((day, i) => {
        if (matches(day)) indices.add(i)
      })
      if (metric === item) showMetric()
      if (!indices.size) {
        metrics.delete(item)
        item.removeAttribute('tabindex')
        return
      }
      metrics.set(item, indices)
      item.tabIndex = 0
      if (item.matches(':hover, :focus-visible')) showMetric(item)
    },
    destroy() {
      controller.abort()
      showMetric()
      observer?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      lastCell?.classList.remove('ic-highlight')
    }
  }
}
