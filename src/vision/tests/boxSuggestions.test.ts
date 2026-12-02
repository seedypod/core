import { describe, expect, it } from 'vitest'
import type { PodBoxRead } from '../../store/types'
import { agrees, differs, DIFFER_SHIFT, iou, nextBoxes, steadyBoxes, SUGGEST_AFTER } from '../boxSuggestions'

const box = { x: 0.2, y: 0.3, w: 0.1, h: 0.12 }
/** The box with its centre moved by these fractions of it, and scaled about that centre. */
const shifted = (dx: number, dy = 0, scale = 1) => ({ x: box.x + (dx + (1 - scale) / 2) * box.w, y: box.y + (dy + (1 - scale) / 2) * box.h, w: box.w * scale, h: box.h * scale })

describe('boxes measured from dot codes (#224)', () => {
  it('counts reads in a row that agree, and starts again on one that doesn\'t', () => {
    let rows: PodBoxRead[] = []
    rows = nextBoxes('upper', rows, [{ slot: 6, suggested: box }], 'a')
    expect(rows).toEqual([{ slot: 6, camera: 'upper', ...box, reads: 1, ts: 'a' }])
    // One read is not enough to offer.
    expect(steadyBoxes(rows, 'upper')).toEqual([])
    // A second read a little off agrees; the latest box is kept.
    rows = nextBoxes('upper', rows, [{ slot: 6, suggested: shifted(0.05, -0.05, 1.05) }], 'b')
    expect(rows[0]).toMatchObject({ reads: 2, ts: 'b', x: shifted(0.05, -0.05, 1.05).x })
    expect(SUGGEST_AFTER).toBe(2)
    expect(steadyBoxes(rows, 'upper').map(b => [b.slot, b.reads])).toEqual([[6, 2]])
    // One bad read elsewhere starts the count again rather than moving a steady box.
    rows = nextBoxes('upper', rows, [{ slot: 6, suggested: shifted(1) }], 'c')
    expect(rows[0]).toMatchObject({ reads: 1, ts: 'c' })
    expect(steadyBoxes(rows, 'upper')).toEqual([])
  })

  it('keeps a pod\'s box through a read without one, and leaves the other camera alone', () => {
    const before: PodBoxRead[] = [
      { slot: 6, camera: 'upper', ...box, reads: 3, ts: 'a' },
      { slot: 17, camera: 'lower', ...box, reads: 2, ts: 'a' },
    ]
    const rows = nextBoxes('upper', before, [{ slot: 6, suggested: null }, { slot: 2 }, { slot: 1, suggested: box }], 'b')
    expect(rows.map(r => [r.slot, r.reads, r.ts])).toEqual([[1, 1, 'b'], [6, 3, 'a']])
    expect(steadyBoxes([...rows, ...before.filter(b => b.camera === 'lower')], 'lower').map(b => b.slot)).toEqual([17])
  })

  it('agrees within a tenth of a box and fifteen percent of its size', () => {
    expect(agrees(box, shifted(0.09, 0.09, 1.1))).toBe(true)
    expect(agrees(box, shifted(0.12))).toBe(false)
    expect(agrees(box, shifted(0, 0.12))).toBe(false)
    expect(agrees(box, shifted(0, 0, 1.2))).toBe(false)
  })

  it('offers a box inside the frame', () => {
    const rows: PodBoxRead[] = [{ slot: 1, camera: 'upper', x: -0.05, y: 0.95, w: 0.2, h: 0.2, reads: 2, ts: 'a' }]
    expect(steadyBoxes(rows, 'upper')).toEqual([{ slot: 1, x: 0, y: 0.8, w: 0.2, h: 0.2, reads: 2, ts: 'a' }])
  })

  it('measures overlap as intersection over union', () => {
    expect(iou(box, box)).toBeCloseTo(1)
    expect(iou(box, shifted(1))).toBe(0)
    expect(iou(box, shifted(0.5))).toBeCloseTo(1 / 3)
    expect(iou({ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 })).toBe(0)
  })

  it('differs meaningfully only when the boxes overlap little or the centre moved a quarter of a box', () => {
    // Noise: nothing to offer.
    expect(differs(box, shifted(0.1, 0.1, 1.05))).toBe(false)
    expect(differs(box, shifted(0.2))).toBe(false)
    // A quarter of a box off.
    expect(differs(box, shifted(DIFFER_SHIFT + 0.01))).toBe(true)
    expect(differs(box, shifted(0, -(DIFFER_SHIFT + 0.01)))).toBe(true)
    // Same centre, much smaller: overlap under 0.6.
    expect(iou(box, shifted(0, 0, 0.7))).toBeLessThan(0.6)
    expect(differs(box, shifted(0, 0, 0.7))).toBe(true)
    expect(differs(box, shifted(0, 0, 0.8))).toBe(false)
    // Beside its cup.
    expect(differs(box, shifted(0.6))).toBe(true)
    // A pod with no box gets one.
    expect(differs(undefined, box)).toBe(true)
  })
})
