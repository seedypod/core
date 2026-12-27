import { X } from 'lucide-react'
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'
import type { Rect } from '@/src/vision/greenArea'
import { clampRegion, type PodRegions } from '@/src/vision/regions'

/** How far an arrow key moves or resizes a box, as a fraction of the frame. */
export const STEP = 0.005
const at = (n: number) => `${n * 100}%`
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Move a box, or resize it from its bottom-right corner, by a fraction of the frame, keeping it inside. */
export function nudge(r: Rect, mode: 'cup' | 'move' | 'size', dx: number, dy: number): Rect {
  if (mode === 'cup') {
    const within = (v: number) => Math.min(2 / 3, Math.max(0, v))
    return { ...r, cup: { x: within((r.cup?.x ?? 1 / 3) + dx / r.w), y: within((r.cup?.y ?? 1 / 3) + dy / r.h) } }
  }
  if (mode === 'move') return clampRegion({ ...r, x: r.x + dx, y: r.y + dy })
  return clampRegion({ ...r, w: Math.min(1 - r.x, r.w + dx), h: Math.min(1 - r.y, r.h + dy) })
}

/**
 * Boxes the pods' dot codes measure (#224), dashed, where they differ from the
 * pod's own; each can be used in its place.
 */
export function SuggestedBoxes({ boxes, onAccept }: { boxes: PodRegions, onAccept: (slot: number) => void }) {
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="suggested-boxes">
      {Object.entries(boxes).map(([slot, r]) => (
        <div key={slot} data-suggested={slot} className="absolute border-[1.5px] border-dashed border-pod-ok" style={{ left: at(r.x), top: at(r.y), width: at(r.w), height: at(r.h) }}>
          <button
            type="button"
            aria-label={`Use suggested box for pod ${slot}`}
            className="pointer-events-auto absolute bottom-0 left-0 cursor-pointer whitespace-nowrap rounded-tr-[4px] border-0 bg-pod-ok px-1 font-mono text-[10px] leading-[14px] text-inverse"
            onPointerDown={e => e.stopPropagation()}
            onClick={() => onAccept(Number(slot))}
          >
            {`${slot} · Use suggested`}
          </button>
        </div>
      ))}
    </div>
  )
}

interface Drag { slot: number, mode: 'cup' | 'move' | 'size', x0: number, y0: number, start: Rect, width: number, height: number }

/**
 * The box each pod is scored on, and the dashed middle third a plant must grow
 * from (#132), drawn over a still as the analysers use them. With `onChange`
 * the boxes can be calibrated (#143): drag one to move it, its corner to resize
 * it, or focus one and use the arrow keys (Shift resizes). With `onRemove` a
 * box the camera can't see a pod in can be removed: its × or Delete. The
 * `active` pod's box is lit, for the tower map beside the photo; pointing at
 * a box or focusing it while editing says so through `onHover` and `onSelect`.
 */
export function PodBounds({ boxes, label, onChange, onRemove, active = null, onHover, onSelect }: {
  boxes: PodRegions
  label?: (slot: number) => string | undefined
  onChange?: (slot: number, r: Rect) => void
  onRemove?: (slot: number) => void
  active?: number | null
  onHover?: (slot: number | null) => void
  onSelect?: (slot: number | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const editing = !!onChange

  const start = (slot: number, mode: Drag['mode']) => (e: PointerEvent<HTMLElement>) => {
    const frame = ref.current?.getBoundingClientRect()
    const box = boxes[slot]
    if (!frame || frame.width === 0 || frame.height === 0 || !box) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { slot, mode, x0: e.clientX, y0: e.clientY, start: box, width: frame.width, height: frame.height }
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d) return
    onChange?.(d.slot, nudge(d.start, d.mode, (e.clientX - d.x0) / d.width, (e.clientY - d.y0) / d.height))
  }
  const end = () => {
    drag.current = null
  }
  const key = (slot: number) => (e: KeyboardEvent<HTMLElement>) => {
    if (onRemove && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      onRemove(slot)
      return
    }
    const arrow = ARROWS[e.key]
    const box = boxes[slot]
    if (!arrow || !box) return
    e.preventDefault()
    onChange?.(slot, nudge(box, e.altKey ? 'cup' : e.shiftKey ? 'size' : 'move', arrow[0] * STEP, arrow[1] * STEP))
  }

  return (
    <div ref={ref} className={cn('absolute inset-0', editing ? 'touch-none' : 'pointer-events-none')} data-testid="pod-bounds" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {Object.entries(boxes).map(([slot, r]) => {
        const s = Number(slot)
        const v = label?.(s)
        const place = { left: at(r.x), top: at(r.y), width: at(r.w), height: at(r.h) }
        const tag = <span className="absolute left-0 top-0 rounded-br-[4px] bg-pod-ready px-1 font-mono text-[10px] leading-[14px] text-inverse">{v ? `${slot} · ${v}` : slot}</span>
        const core = <span data-cup={slot} className="absolute size-1/3 cursor-crosshair border border-dashed border-pod-ready" style={{ left: at(r.cup?.x ?? 1 / 3), top: at(r.cup?.y ?? 1 / 3) }} onPointerDown={editing ? start(s, 'cup') : undefined} />
        return editing
          ? (
              <div
                key={slot}
                data-slot={slot}
                data-active={active === s || undefined}
                role="button"
                tabIndex={0}
                aria-label={`Pod ${slot} box`}
                className={cn('absolute cursor-move border-[1.5px] bg-pod-ready/10 outline-none focus-visible:border-fg', active === s ? 'border-fg' : 'border-pod-ready')}
                style={place}
                onPointerDown={start(s, 'move')}
                onPointerEnter={() => onHover?.(s)}
                onPointerLeave={() => onHover?.(null)}
                onFocus={() => onSelect?.(s)}
                onBlur={() => onSelect?.(null)}
                onKeyDown={key(s)}
              >
                {tag}
                {core}
                <span data-handle={slot} aria-hidden className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize rounded-[3px] border border-inverse bg-pod-ready" onPointerDown={start(s, 'size')} />
                {onRemove && (
                  <button
                    type="button"
                    aria-label={`Remove pod ${slot} box`}
                    className="absolute -right-2 -top-2 flex size-4 cursor-pointer items-center justify-center rounded-[3px] border border-inverse bg-pod-ready p-0 text-inverse"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={() => onRemove(s)}
                  >
                    <X size={10} strokeWidth={3} />
                  </button>
                )}
              </div>
            )
          : (
              <div key={slot} data-slot={slot} data-active={active === s || undefined} className={cn('absolute border-[1.5px]', active === s ? 'border-fg' : 'border-pod-ready')} style={place}>
                {core}
                {tag}
              </div>
            )
      })}
    </div>
  )
}
