/**
 * Pod boxes measured from dot codes (#224). Each code podvision reads on a
 * pod-ID still comes with the box its line of dots puts the pod in: the cup's
 * opening sits a set distance above the line, in line lengths. Core keeps each
 * pod's latest such box, and offers it in Pod bounds once two reads in a row
 * agree on it (one bad read moves nothing) and it differs from the pod's box
 * enough to matter. Accepting one is an ordinary calibration (#143); nothing
 * is applied without the owner.
 */
import type { PodBoxRead } from '../store/types'
import type { Rect } from './greenArea'
import { clampRegion, type Camera } from './regions'

/** Reads in a row that must agree on a box before it is offered. */
export const SUGGEST_AFTER = 2
/** Two reads agree when their centres are within this fraction of the box's side, in x and in y… */
export const AGREE_SHIFT = 0.1
/** …and their sides within this fraction of each other. */
export const AGREE_SIZE = 0.15
/** A box differs enough to offer another when they overlap less than this (intersection over union)… */
export const DIFFER_IOU = 0.6
/** …or the other's centre is further than this fraction of the box's size from its own. */
export const DIFFER_SHIFT = 0.25

const centre = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const

/** Whether two reads put a pod's box in the same place. */
export function agrees(a: Rect, b: Rect): boolean {
  const [ax, ay] = centre(a)
  const [bx, by] = centre(b)
  return Math.abs(ax - bx) <= AGREE_SHIFT * a.w && Math.abs(ay - by) <= AGREE_SHIFT * a.h
    && Math.abs(b.w / a.w - 1) <= AGREE_SIZE && Math.abs(b.h / a.h - 1) <= AGREE_SIZE
}

/**
 * One camera's measured boxes after a pod-ID read. A pod read with a box
 * counts one more read in a row where it agrees with the last, and starts
 * again at one where it doesn't; a pod read without one (no code, a leaf over
 * the dots) keeps what it had.
 */
export function nextBoxes(camera: Camera, before: PodBoxRead[], read: Array<{ slot: number, suggested?: Rect | null }>, ts: string): PodBoxRead[] {
  const out = new Map(before.filter(b => b.camera === camera).map(b => [b.slot, b]))
  for (const { slot, suggested } of read) {
    if (!suggested) continue
    const prev = out.get(slot)
    out.set(slot, { slot, camera, ...suggested, reads: prev && agrees(prev, suggested) ? prev.reads + 1 : 1, ts })
  }
  return [...out.values()].sort((a, b) => a.slot - b.slot)
}

/** Measured boxes steady enough to offer, kept inside the frame. */
export function steadyBoxes(boxes: PodBoxRead[], camera: Camera): Array<Rect & { slot: number, reads: number, ts: string }> {
  return boxes
    .filter(b => b.camera === camera && b.reads >= SUGGEST_AFTER)
    .map(b => ({ slot: b.slot, ...clampRegion(b), reads: b.reads, ts: b.ts }))
}

/** How much two boxes overlap: their intersection's area over their union's, 0–1. */
export function iou(a: Rect, b: Rect): number {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const both = w * h
  const union = a.w * a.h + b.w * b.h - both
  return union > 0 ? both / union : 0
}

/** Whether a suggested box is worth offering over a pod's box: off it by more than noise, or the pod has none. */
export function differs(box: Rect | undefined, suggested: Rect): boolean {
  if (!box) return true
  const [bx, by] = centre(box)
  const [sx, sy] = centre(suggested)
  return iou(box, suggested) < DIFFER_IOU || Math.hypot((sx - bx) / box.w, (sy - by) / box.h) > DIFFER_SHIFT
}
