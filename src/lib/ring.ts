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
