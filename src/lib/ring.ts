/**
 * SVG path of a ring slice in a 200×200 viewBox, between two angles (radians,
 * clockwise from the top) and two radii.
 */
export function ringSlice(
  from: number,
  to: number,
  inner: number,
  outer: number
): string {
  const at = (radius: number, angle: number) =>
    `${(100 + radius * Math.sin(angle)).toFixed(2)} ${(100 - radius * Math.cos(angle)).toFixed(2)}`
  const large = to - from > Math.PI ? 1 : 0
  return `M${at(outer, from)}A${outer} ${outer} 0 ${large} 1 ${at(outer, to)}L${at(inner, to)}A${inner} ${inner} 0 ${large} 0 ${at(inner, from)}Z`
}

/** Radius and thickness of the status ring's rounded arcs (200×200 viewBox). */
export const ARC_RADIUS = 85
export const ARC_WIDTH = 18

const CAP = ARC_WIDTH / 2 / ARC_RADIUS
const GAP = 0.055
/** Room for the two rounded ends, the gap and a bit of line between them. */
const MIN_ARC = 2 * CAP + GAP + 0.05

/**
 * Where each arc of the status ring starts and ends (radians, clockwise from
 * the top, rounded ends left out). Sized by weight, except that small ones are
 * widened to stay visible, so read exact numbers from the text beside it.
 */
export function ringArcs(
  weights: number[]
): Array<{ from: number; to: number }> {
  const small = new Set<number>()
  let scale = 0
  for (;;) {
    const rest = weights.reduce(
      (sum, w, i) => (small.has(i) ? sum : sum + w),
      0
    )
    scale = rest > 0 ? (2 * Math.PI - small.size * MIN_ARC) / rest : 0
    const next = weights.findIndex(
      (w, i) => !small.has(i) && w * scale < MIN_ARC
    )
    if (next === -1) break
    small.add(next)
  }
  let angle = 0
  return weights.map((w, i) => {
    const start = angle
    angle += small.has(i) ? MIN_ARC : w * scale
    return { from: start + CAP + GAP / 2, to: angle - CAP - GAP / 2 }
  })
}

/** SVG path along the middle of the ring; the stroke gives it thickness. */
export function arcPath(from: number, to: number): string {
  const at = (angle: number) =>
    `${(100 + ARC_RADIUS * Math.sin(angle)).toFixed(2)} ${(100 - ARC_RADIUS * Math.cos(angle)).toFixed(2)}`
  return `M${at(from)}A${ARC_RADIUS} ${ARC_RADIUS} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(to)}`
}
