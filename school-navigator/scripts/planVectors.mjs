export function multiply(a, b) {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]
}

export function pathRings(data, matrix, minimumPoints = 3, closeLoops = false) {
  const rings = []
  let ring = []
  let current = [0, 0]
  const add = (point) => {
    current = point
    ring.push([matrix[0] * point[0] + matrix[2] * point[1] + matrix[4],
      matrix[1] * point[0] + matrix[3] * point[1] + matrix[5]].map((v) => Math.round(v * 1000) / 1000))
  }
  const finish = () => {
    if (ring.length >= minimumPoints) rings.push(ring)
    ring = []
  }
  for (let i = 0; i < data.length;) {
    const op = data[i++]
    if (op === 0) { finish(); add([data[i++], data[i++]]) }
    else if (op === 1) add([data[i++], data[i++]])
    else if (op === 2 || op === 3) {
      const start = current
      const c1 = [data[i++], data[i++]]
      const c2 = op === 2 ? [data[i++], data[i++]] : c1
      const end = [data[i++], data[i++]]
      for (let step = 1; step <= 16; step++) {
        const t = step / 16, u = 1 - t
        add(start.map((v, axis) => op === 2
          ? u ** 3 * v + 3 * u ** 2 * t * c1[axis] + 3 * u * t ** 2 * c2[axis] + t ** 3 * end[axis]
          : u ** 2 * v + 2 * u * t * c1[axis] + t ** 2 * end[axis]))
      }
    } else if (op === 4) { if (closeLoops && ring.length) ring.push(ring[0]); finish() }
    else throw new Error(`Unsupported PDF drawing operator ${op}`)
  }
  finish()
  return rings
}

export function ringArea(ring) {
  return Math.abs(ring.reduce((sum, p, i) => {
    const next = ring[(i + 1) % ring.length]
    return sum + p[0] * next[1] - next[0] * p[1]
  }, 0) / 2)
}
