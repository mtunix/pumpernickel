// Vectors for the exercise figure: x is ahead of it, y up, z to its right; metres and degrees.
export type V = [number, number, number]

export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a: V) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V): V => mul(a, 1 / (len(a) || 1))
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** The sum of several vectors. */
export const sum = (...all: V[]): V => all.reduce(add, [0, 0, 0])

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The point t of the way from a to b. */
export const at = (a: V, b: V, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x))
/** 0…1 with a soft start and end. */
export const smooth = (x: number) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

/** 0…1 while t goes from `from` to `to`: evenly, but for a soft start and end. */
export function glide(t: number, from: number, to: number) {
  const x = clamp((t - from) / (to - from))
  const soft = 0.15
  const early = (x: number) => (x < soft ? (x * x) / (2 * soft) : x - soft / 2) / (1 - soft)
  return x < 0.5 ? early(x) : 1 - early(1 - x)
}

export const D = Math.PI / 180
export const cos = (degrees: number) => Math.cos(degrees * D)
export const sin = (degrees: number) => Math.sin(degrees * D)

export const X: V = [1, 0, 0]
export const Y: V = [0, 1, 0]
export const Z: V = [0, 0, 1]

/** What of v is at right angles to the unit vector n. */
export const reject = (v: V, n: V): V => sub(v, mul(n, dot(v, n)))
/** v turned about the unit axis n (right hand). */
export const spin = (v: V, n: V, degrees: number): V => sum(mul(v, cos(degrees)), mul(cross(n, v), sin(degrees)), mul(n, dot(n, v) * (1 - cos(degrees))))
/** Up, leaning ahead by so many degrees (90: straight ahead, -90: straight back). */
export const lean = (degrees: number): V => [sin(degrees), cos(degrees), 0]
/** What was ahead, after leaning ahead by so many degrees. */
export const front = (degrees: number): V => [cos(degrees), -sin(degrees), 0]

/** A smooth curve through values evenly spaced over t = 0…1. */
export function table(values: number[], t: number) {
  const x = clamp(t) * (values.length - 1)
  const i = Math.min(values.length - 2, Math.floor(x))
  const u = x - i
  const [b, c] = [values[i], values[i + 1]]
  const a = values[i - 1] ?? 2 * b - c
  const d = values[i + 2] ?? 2 * c - b
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

/** The point of a chain of two (upper arm and forearm, thigh and shin) from a to `target`, bending towards `pole`. */
export function reach(a: V, target: V, pole: V, first: number, second: number) {
  const d = sub(target, a)
  const n = Math.min(len(d), first + second - 0.001)
  const u = norm(d)
  const x = (first * first - second * second + n * n) / (2 * n)
  const h = Math.sqrt(Math.max(0, first * first - x * x))
  const out = norm(reject(pole, u))
  return { middle: sum(a, mul(u, x), mul(out, h)), end: add(a, mul(u, n)), out, short: len(d) - n }
}
