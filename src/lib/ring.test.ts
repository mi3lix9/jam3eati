import { describe, expect, test } from "bun:test"

import { ringArcs } from "@/lib/ring"

const length = (a: { from: number; to: number }) => a.to - a.from

describe("ringArcs", () => {
  test("follows the weights and stays inside the ring", () => {
    const arcs = ringArcs([2, 1, 1])
    expect(arcs[0].from).toBeGreaterThan(0)
    expect(arcs[2].to).toBeLessThan(2 * Math.PI)
    expect(length(arcs[0])).toBeGreaterThan(length(arcs[1]))
    expect(length(arcs[1])).toBeCloseTo(length(arcs[2]))
  })

  test("keeps tiny groups visible without overlapping", () => {
    const arcs = ringArcs([1000, 1, 1, 1, 1, 1])
    for (const [i, arc] of arcs.entries()) {
      expect(length(arc)).toBeGreaterThan(0)
      if (i > 0) expect(arc.from).toBeGreaterThan(arcs[i - 1].to)
    }
    expect(arcs[5].to).toBeLessThan(2 * Math.PI)
  })
})
