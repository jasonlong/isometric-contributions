// Each day supplies a week, weekday, height in pixels and 0xRRGGBB color.
export function createChart(canvas, days) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  const frame = ctx.createImageData(width, height)
  const pixels = new Uint32Array(frame.data.buffer)
  const weeks = 1 + Math.max(...days.map((day) => day.week))
  const tallest = Math.max(...days.map((day) => day.height))
  const bars = days.map((day, id) => ({ day, id, fade: 0 }))
  const order = bars.slice()
  const rad = Math.PI / 180
  const tile = 15 * Math.SQRT2
  let half, c, s, tilt, edge, near, far

  // Canvas ImageData stores RGBA bytes. Pack a pixel once per face.
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0]
  function shade(rgb, delta, alpha) {
    const r = Math.max(0, (rgb >> 16) - delta)
    const g = Math.max(0, ((rgb >> 8) & 255) - delta)
    const b = Math.max(0, (rgb & 255) - delta)
    return littleEndian
      ? (alpha << 24) | (b << 16) | (g << 8) | r
      : (r << 24) | (g << 16) | (b << 8) | alpha
  }

  // Intersect a vertical screen line with the projected tile. Shared edges
  // round identically on adjacent bars, even at fractional camera angles.
  function span(bar, px) {
    const x = px + 0.5 - bar.x
    if (x < -edge || x >= edge) return false
    const back = Math.max((-half - x * c) / s, (-half + x * s) / c)
    const front = Math.min((half - x * c) / s, (half + x * s) / c)
    // Bias half-pixel ties consistently across both sides of a shared edge.
    near = Math.round(bar.y + front * tilt + 1e-7)
    far = Math.round(bar.y + back * tilt + 1e-7) - bar.h
    return true
  }

  // Composite only the translucent faces so the bars behind them stay visible.
  function blend(pos, face, opacity) {
    const data = frame.data
    const offset = pos * 4
    const alpha = opacity + (1 - opacity) * (data[offset + 3] / 255)
    const weight = opacity / alpha
    for (let i = 0; i < 3; i++) {
      const channel = (face >>> (littleEndian ? i * 8 : 24 - i * 8)) & 255
      data[offset + i] += (channel - data[offset + i]) * weight
    }
    data[offset + 3] = alpha * 255
  }

  function draw(bar, color, alpha, target) {
    const opacity = 1 - 0.62 * bar.fade
    const top = shade(color, 0, alpha)
    const left = shade(color, Math.round(30 + 14 * s), alpha)
    const right = shade(color, Math.round(30 - 14 * c), alpha)
    const split = bar.x + half * (c - s)
    const end = Math.min(width, Math.ceil(bar.x + edge))
    for (let x = Math.max(0, Math.floor(bar.x - edge)); x < end; x++) {
      // Fully reveal the blue day where the two silhouettes overlap.
      const overlaps = target && span(target, x)
      const topY = far
      const bottomY = near
      if (!span(bar, x)) continue
      const side = x + 0.5 < split ? left : right
      const bottom = Math.min(height, near)
      let y = Math.max(0, far)
      let pos = y * width + x
      for (; y < bottom; y++, pos += width) {
        const face = y < near - bar.h ? top : side
        if (!bar.fade) pixels[pos] = face
        else if (overlaps && y >= topY && y < bottomY) {
          if (bar.fade < 1) blend(pos, face, 1 - bar.fade)
        } else blend(pos, face, opacity)
      }
    }
  }

  function obscures(bar, target) {
    if (Math.abs(bar.x - target.x) >= 2 * edge) return false
    const end = Math.min(bar.x, target.x) + edge
    for (let x = Math.floor(Math.max(bar.x, target.x) - edge); x < end; x++) {
      if (!span(target, x) || near <= far) continue
      const bottom = near
      if (span(bar, x) && far < bottom && near > far) return true
    }
    return false
  }

  // Track each blocker independently so shared neighbors stay translucent
  // when the pointer crosses from one day to the next.
  function fadeBar(bar, to, now) {
    if (now === null) {
      bar.fade = to
      bar.to = to
    } else if (bar.to !== to) {
      bar.from = bar.fade
      bar.to = to
      bar.start = now
    }
    if (bar.fade === to) return false
    const remaining = Math.max(0, 1 - (now - bar.start) / 120)
    bar.fade = to + (bar.from - to) * remaining ** 2
    return remaining > 0
  }

  function render(
    {
      rotation = 45,
      elevation = 30,
      heightScale = 1,
      hovered = -1,
      metric,
      inactiveAlpha = 48,
      accent = 0x0969da
    } = {},
    now = null
  ) {
    const cos = Math.cos(rotation * rad)
    const sin = Math.sin(rotation * rad)
    // Reflect the grid into the first quadrant so all sides use one formula.
    c = Math.max(1e-9, Math.abs(cos))
    s = Math.max(1e-9, Math.abs(sin))
    if (cos * sin < 0) [c, s] = [s, c]
    tilt = Math.sin(elevation * rad)
    const rise = Math.cos(elevation * rad) / Math.cos(30 * rad)
    const maxRise = tallest * rise
    const scale = Math.min(
      1,
      (width - 44) / (tile * (weeks * Math.abs(cos) + 7 * Math.abs(sin))),
      (height - 44) /
        (tile * (weeks * Math.abs(sin) + 7 * Math.abs(cos)) * tilt + maxRise)
    )
    half = (tile * scale) / 2
    edge = half * (c + s)
    const cy = (height + maxRise * scale) / 2
    for (const bar of bars) {
      const { week, weekday, height: h } = bar.day
      const u = (week * 2 - weeks + 1) * half
      const v = (weekday * 2 - 6) * half
      bar.x = width / 2 + u * cos - v * sin
      bar.depth = u * sin + v * cos
      bar.y = cy + bar.depth * tilt
      bar.h = Math.round((3 + (h - 3) * heightScale) * scale * rise)
      bar.focus = metric?.has(bar.id) ?? false
    }
    order.sort((a, b) => a.focus - b.focus || a.depth - b.depth)
    pixels.fill(0)
    let target
    let animating = false
    for (const bar of order) {
      const dim = metric && !bar.focus
      const blue = metric ? bar.focus : bar.id === hovered
      const blocker = !dim && target && obscures(bar, target)
      if (fadeBar(bar, blocker ? 1 : 0, blue || dim ? null : now))
        animating = true
      const alpha =
        metric && bar.focus && metric.size > 1
          ? Math.round(255 * (bar.day.strength ?? 1))
          : 255
      draw(
        bar,
        blue ? accent : bar.day.color,
        dim ? inactiveAlpha : alpha,
        blocker ? target : null
      )
      if (!metric && blue) target = bar
    }
    ctx.putImageData(frame, 0, 0)
    return animating
  }

  function pick(x, y) {
    const contains = (bar) => span(bar, Math.floor(x)) && y >= far && y < near
    for (let i = order.length - 1; i >= 0; i--) {
      const bar = order[i]
      if (contains(bar)) return bar.id
    }
    return -1
  }
  return { render, pick }
}
