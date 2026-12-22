import { expect, it, vi } from 'vitest'
import { createChart } from './renderer.js'

function fixture(days) {
  const width = 240
  const height = 240
  const data = new Uint8ClampedArray(width * height * 4)
  const ctx = {
    createImageData: vi.fn(() => ({ data })),
    putImageData: vi.fn()
  }
  const chart = createChart({ width, height, getContext: () => ctx }, days)
  function pixel(x, y) {
    const offset = 4 * (y * width + x)
    return [...data.subarray(offset, offset + 4)]
  }
  return { ...chart, ctx, pixel }
}

const days = Array.from({ length: 49 }, (_, id) => ({
  week: Math.floor(id / 7),
  weekday: id % 7,
  height: id === 24 ? 103 : 3,
  color: 0x40c463
}))

it('reveals a hidden day without moving the pointer target', () => {
  const { render, pick, pixel, ctx } = fixture(days)
  // At 45 degrees Monday in week 2 is directly behind Wednesday in week 4.
  const x = 120
  const y = 137
  const view = { hovered: 8, accent: 0x4493f8 }
  render()
  const original = pixel(x, y)
  expect(render(view, 0)).toBe(true)
  expect(pixel(x, y)).toEqual(original)
  expect(render(view, 16)).toBe(true)
  expect(pixel(x, y)).not.toEqual(original)
  expect(pixel(x, y)).not.toEqual([68, 147, 248, 255])
  expect(render(view, 120)).toBe(false)
  expect(pick(x, y)).toBe(24)
  expect(pixel(x, y)).toEqual([68, 147, 248, 255])
  render({ heightScale: 0 })
  expect(pick(x, y)).toBe(8)
  expect(ctx.createImageData).toHaveBeenCalledTimes(1)
})

it('blends a green foreground bar over the scene and keeps the active day solid', () => {
  // Three aligned bars. The front bar covers the middle day and part of the back.
  const stack = [70, 3, 40].map((height, i) => ({
    week: 0,
    weekday: i + 1,
    color: 0x40c463,
    height
  }))
  const { render, pixel } = fixture(stack)
  const view = { rotation: 0, hovered: 1 }
  render({ rotation: 0 })
  const green = pixel(120, 155).slice(0, 3)
  render(view)
  const overBar = pixel(120, 120)
  const [r, g, b, alpha] = pixel(120, 155)
  expect([r, g, b]).toEqual(green)
  expect(alpha).toBeGreaterThan(0)
  expect(alpha).toBeLessThan(255)
  expect(overBar[3]).toBe(255)
  expect(pixel(120, 141)).toEqual([9, 105, 218, 255])

  stack[0].color = 0x116329
  render(view)
  expect(pixel(120, 120)).not.toEqual(overBar)
  expect(pixel(120, 155)).toEqual([r, g, b, alpha])
  expect(render({ rotation: 0 }, 200)).toBe(true)
  render({ rotation: 0 }, 240)
  expect(pixel(120, 155)[3]).toBeGreaterThan(alpha)
  expect(pixel(120, 155)[3]).toBeLessThan(255)
  expect(render({ rotation: 0 }, 320)).toBe(false)
  expect(pixel(120, 155)).toEqual([...green, 255])
})

it('applies the theme opacity only outside a metric preview', () => {
  const { render, pixel } = fixture(days)
  const view = { rotation: 0, elevation: 90, metric: new Set([24, 25]) }
  render(view)
  expect(pixel(141, 120)[3]).toBe(48)
  render({ ...view, inactiveAlpha: 112 })
  expect(pixel(141, 120)[3]).toBe(112)
  expect(pixel(120, 141)[3]).toBe(255)
  expect(pixel(120, 120)[3]).toBe(255)
  render({ ...view, inactiveAlpha: 112, metric: undefined })
  expect(pixel(141, 120)[3]).toBe(255)
})

it('shows metric days above the other weeks and preserves activity levels', () => {
  const sample = days.map((day) => ({ ...day, strength: 0.7 }))
  const { render, pixel } = fixture(sample)
  render({ metric: new Set([8]) })
  expect(pixel(120, 137)).toEqual([9, 105, 218, 255])
  const view = { rotation: 0, elevation: 90, metric: new Set([24, 31]) }
  render(view)
  expect(pixel(120, 120)).toEqual([9, 105, 218, 179])
  expect(pixel(141, 120)).toEqual([9, 105, 218, 179])
  expect(pixel(120, 141)[3]).toBe(48)
  render({ ...view, metric: undefined })
  expect(pixel(120, 120)).toEqual([64, 196, 99, 255])
})

it('uses the theme accent only on the current day', () => {
  const { render, pixel } = fixture(days)
  const view = { rotation: 0, elevation: 90 }
  render(view)
  expect(pixel(120, 120)).toEqual([64, 196, 99, 255])
  render({ ...view, hovered: 24, accent: 0x4493f8 })
  expect(pixel(120, 120)).toEqual([68, 147, 248, 255])
  render({ ...view, hovered: 31 })
  expect(pixel(120, 120)).toEqual([64, 196, 99, 255])
  expect(pixel(141, 120)).toEqual([9, 105, 218, 255])
})

it.each([0, 45, 89.9, 135, 180, 225, 270, 315, 360])(
  'keeps a continuous pickable overhead grid at %s degrees',
  (rotation) => {
    const { render, pick, pixel } = fixture(days)
    render({ rotation, elevation: 90 })
    const found = new Set()
    let mismatches = 0
    let gaps = 0
    for (let x = 0; x < 240; x++) {
      let last = -1
      for (let y = 0; y < 240; y++) {
        const id = pick(x, y)
        if (id >= 0 !== (pixel(x, y)[3] !== 0)) mismatches++
        if (id < 0) continue
        found.add(id)
        if (last >= 0 && last !== y - 1) gaps++
        last = y
      }
    }
    expect(found.size).toBe(days.length)
    expect(mismatches).toBe(0)
    expect(gaps).toBe(0)
  }
)
