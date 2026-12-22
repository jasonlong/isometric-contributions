/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from 'vitest'
import { mountChart } from './chart.js'
import { createChart } from './renderer.js'

vi.mock('./renderer.js', () => ({ createChart: vi.fn() }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function setup(reduced = false) {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener() {}
  }))
  let notify
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback) {
        notify = callback
      }
      observe() {}
      disconnect = disconnect
    }
  )
  let lastView
  const pick = vi.fn(() => -1)
  createChart.mockReturnValue({
    pick,
    render: (view) => {
      lastView = { ...view }
    }
  })
  const wrapper = document.createElement('div')
  const calendar = document.createElement('div')
  const days = [1, 2].map((n) => ({
    date: new Date(Date.UTC(2025, 0, n)),
    week: 0,
    count: n
  }))
  const metric = document.createElement('div')
  metric.dataset.icMetric = 'best'
  wrapper.append(metric)
  const chart = mountChart(wrapper, calendar, days, 2)
  chart.setMetric('best', (d) => d.count === 2)
  const canvas = wrapper.querySelector('canvas')
  Object.defineProperty(canvas, 'clientWidth', { value: 300 })
  canvas.setPointerCapture = vi.fn()
  return {
    chart,
    canvas,
    pick,
    metric,
    hint: wrapper.querySelector('.ic-drag-hint'),
    disconnect,
    flat: wrapper.querySelector('.ic-flat'),
    reset: wrapper.querySelector('.ic-reset'),
    view: () => lastView,
    drag(dx, dy, duration = 100, hold = 100) {
      const start = {
        button: 0,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        timeStamp: 0
      }
      const end = { ...start, clientX: dx, clientY: dy, timeStamp: duration }
      canvas.onpointerdown(start)
      canvas.onpointermove(end)
      canvas.onpointerup({ ...end, timeStamp: duration + hold })
    },
    visible(ratio) {
      notify([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])
    },
    after(ms) {
      vi.advanceTimersByTime(ms)
      return lastView.heightScale
    }
  }
}

it('hides the orbit hint on drag and restores it when Reset finishes', () => {
  const { chart, hint, drag, reset, after } = setup()
  expect(hint.textContent).toContain('Drag to rotate')
  drag(0, 0)
  expect(hint.hidden).toBe(false)
  drag(12, 0)
  expect(hint.hidden).toBe(true)
  reset.click()
  after(220)
  expect(hint.hidden).toBe(true)
  after(260)
  expect(hint.hidden).toBe(false)
  chart.destroy()
})

it('picks again under a stationary mouse after the rise, flatten and reset', () => {
  const { chart, canvas, pick, view, visible, after, flat, drag, reset } =
    setup()
  pick.mockImplementation(() =>
    view().heightScale === 1 && view().rotation === 45 ? 1 : 0
  )
  const move = () =>
    canvas.onpointermove({ clientX: 50, clientY: 50, pointerType: 'mouse' })
  visible(1)
  after(30)
  move()
  after(50)
  expect(view().hovered).toBe(0)
  after(700)
  expect(view().hovered).toBe(1)
  flat.click()
  after(240)
  expect(view().hovered).toBe(0)
  drag(40, 20)
  reset.click()
  move()
  after(540)
  expect(view().hovered).toBe(1)
  canvas.onpointerleave({ pointerType: 'mouse' })
  flat.click()
  after(220)
  expect(view().hovered).toBe(-1)
  chart.destroy()
})

it('switches from a keyboard metric to a pointer day and respects keyboard navigation', () => {
  const { chart, canvas, pick, view, metric, after } = setup(true)
  pick.mockReturnValue(0)
  metric.dispatchEvent(new Event('focus'))
  after(20)
  expect(view().metric).toEqual(new Set([1]))
  canvas.onpointermove({ pointerType: 'mouse', clientX: 50, clientY: 50 })
  after(50)
  expect(view().metric).toBeUndefined()
  expect(view().hovered).toBe(0)
  canvas.onkeydown({ key: 'ArrowDown', preventDefault() {} })
  after(50)
  expect(view().hovered).toBe(1)
  chart.destroy()
})

it('keeps a touch readout until a second tap, outside press, or drag', () => {
  const { chart, canvas, pick, view, after } = setup(true)
  pick.mockReturnValue(0)
  const touch = {
    pointerType: 'touch',
    pointerId: 2,
    button: 0,
    clientX: 50,
    clientY: 50,
    timeStamp: 1
  }
  const tap = () => {
    canvas.onpointerdown(touch)
    canvas.onpointerup(touch)
    canvas.onpointerleave(touch)
    after(200)
  }
  tap()
  expect(view().hovered).toBe(0)
  tap()
  expect(view().hovered).toBe(-1)
  tap()
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  after(20)
  expect(view().hovered).toBe(-1)
  canvas.onpointerdown(touch)
  canvas.onpointermove({ ...touch, clientX: 72, timeStamp: 80 })
  canvas.onpointerup({ ...touch, clientX: 72, timeStamp: 160 })
  after(40)
  expect(view().hovered).toBe(-1)
  chart.destroy()
})

it('offers only Flatten and Reset, and Reset clears the pressed state', () => {
  const { chart, flat, reset, after } = setup()
  expect([...flat.parentElement.querySelectorAll('button')]).toEqual([
    flat,
    reset
  ])
  flat.click()
  after(20)
  expect(flat.classList.contains('selected')).toBe(true)
  expect(flat.getAttribute('aria-pressed')).toBe('true')
  expect(reset.disabled).toBe(false)
  reset.click()
  after(20)
  expect(flat.classList.contains('selected')).toBe(false)
  expect(flat.getAttribute('aria-pressed')).toBe('false')
  expect(reset.disabled).toBe(true)
  chart.destroy()
})

it('disables Reset at the default view, including the entrance and manual return', () => {
  const { chart, reset, visible, after, drag, flat } = setup()
  expect(reset.disabled).toBe(true)
  visible(1)
  after(200)
  expect(reset.disabled).toBe(true)
  after(500)
  for (const [x, y] of [
    [45, 0],
    [0, -20]
  ]) {
    drag(x, y)
    after(20)
    expect(reset.disabled).toBe(false)
    drag(-x, -y)
    after(20)
    expect(reset.disabled).toBe(true)
  }
  flat.click()
  after(30)
  expect(reset.disabled).toBe(false)
  flat.click()
  after(30)
  expect(reset.disabled).toBe(true)
  chart.destroy()
})

it('rises on entry and only replays after fully leaving the viewport', () => {
  const { chart, disconnect, visible, after, flat } = setup()
  visible(0.1)
  expect(after(800)).toBe(0)
  expect(flat.getAttribute('aria-pressed')).toBe('false')
  visible(0.8)
  const middle = after(320)
  expect(middle).toBeGreaterThan(0)
  expect(middle).toBeLessThan(1)
  expect(after(400)).toBe(1)
  visible(0.1)
  visible(0.8)
  expect(after(100)).toBe(1)
  visible(0)
  expect(after(100)).toBe(0)
  visible(1)
  expect(after(800)).toBe(1)
  chart.destroy()
  expect(disconnect).toHaveBeenCalled()
})

it('moves the near edge with the pointer and stops precisely on slow releases', () => {
  const { chart, drag, after, view } = setup()
  drag(12, 9, 100, 0)
  after(200)
  expect(view()).toMatchObject({ rotation: 33, elevation: 39 })
  drag(-12, -9)
  after(200)
  expect(view()).toMatchObject({ rotation: 45, elevation: 30 })
  chart.destroy()
})

it('coasts briefly on a flick and respects the tilt limits', () => {
  const { chart, drag, after, view } = setup()
  drag(42, 0, 20, 0)
  after(50)
  expect(view().rotation).toBeGreaterThan(354)
  after(150)
  expect(view().rotation).toBeCloseTo(354)
  drag(0, 70, 20, 0)
  after(250)
  expect(view().elevation).toBe(90)
  drag(0, -100, 20, 0)
  after(250)
  expect(view().elevation).toBe(8)
  chart.destroy()
})

it('stops coasting on a new drag or Reset', () => {
  const { chart, drag, after, view, reset } = setup()
  drag(18, 0, 20, 0)
  after(50)
  const angle = view().rotation
  drag(-10, 0)
  after(200)
  expect(view().rotation).toBeCloseTo(angle + 10)
  drag(15, 0, 20, 0)
  after(32)
  reset.click()
  after(500)
  expect(view().rotation).toBe(45)
  chart.destroy()
})

it('resets rotation by the shortest arc and restores tilt and height together', () => {
  const { chart, visible, after, flat, drag, reset, view } = setup()
  visible(1)
  after(800)
  drag(60, 30)
  flat.click()
  after(200)
  expect(view()).toMatchObject({ rotation: 345, elevation: 60, heightScale: 0 })
  reset.click()
  after(225)
  expect(view().rotation).toBeGreaterThan(10)
  expect(view().rotation).toBeLessThan(20)
  expect(view().elevation).toBeCloseTo(45, -1)
  expect(view().heightScale).toBeCloseTo(0.5, 1)
  after(250)
  expect(view()).toMatchObject({ rotation: 45, elevation: 30, heightScale: 1 })
  chart.destroy()
})

it('lets a new drag take over from the current reset angle', () => {
  const { chart, visible, after, drag, reset, view } = setup()
  visible(1)
  after(800)
  drag(-90, 0)
  reset.click()
  after(160)
  expect(reset.disabled).toBe(true)
  const angle = view().rotation
  drag(15, 0)
  after(500)
  expect(view().rotation).toBeCloseTo(angle - 15)
  expect(reset.disabled).toBe(false)
  chart.destroy()
})

it('keeps a manual Flatten selection across scrolls', () => {
  const { chart, visible, after, flat } = setup()
  visible(1)
  after(250)
  flat.click()
  expect(after(200)).toBe(0)
  visible(0)
  visible(1)
  expect(after(800)).toBe(0)
  expect(flat.getAttribute('aria-pressed')).toBe('true')
  chart.destroy()
})

it('renders and resets immediately with reduced motion', () => {
  const { chart, visible, after, drag, reset, view, hint } = setup(true)
  visible(0)
  expect(after(20)).toBe(1)
  visible(1)
  expect(after(20)).toBe(1)
  drag(90, -20, 20, 0)
  after(200)
  expect(view()).toMatchObject({ rotation: 315, elevation: 10 })
  expect(hint.hidden).toBe(true)
  reset.click()
  after(20)
  expect(hint.hidden).toBe(false)
  expect(view()).toMatchObject({ rotation: 45, elevation: 30, heightScale: 1 })
  chart.destroy()
})
