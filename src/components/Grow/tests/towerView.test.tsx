// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TowerMountOptions } from '../towerRenderer'
import type { TowerState } from '../towerScene'
import type { PodHarvest } from '../towerScene'
import { PodCallout, TowerView } from '../TowerView'

const { mounted } = vi.hoisted(() => ({ mounted: { opts: null as TowerMountOptions | null, updates: [] as TowerState[], disposed: 0, fail: false, at: null as { x: number, y: number } | null } }))

vi.mock('../towerRenderer', () => ({
  mountTower: (_host: HTMLElement, opts: TowerMountOptions) => {
    if (mounted.fail) throw new Error('no context')
    mounted.opts = opts
    queueMicrotask(opts.onReady)
    return { update: (s: TowerState) => mounted.updates.push(s), anchor: () => mounted.at, dispose: () => mounted.disposed++ }
  },
}))

const pods = [{ slot: 1, status: 'growing' as const, plant: 'Basil', green: 0.42 }, { slot: 2, status: 'empty' as const, plant: null }]

beforeEach(() => {
  Object.assign(mounted, { opts: null, updates: [], disposed: 0, fail: false, at: null })
  HTMLCanvasElement.prototype.getContext = (() => ({})) as unknown as HTMLCanvasElement['getContext']
  vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TowerView', () => {
  it('mounts the renderer, feeds it state and shows the controls and legend', async () => {
    render(<TowerView pods={pods} waterPct={60} lightLevel={70} selected={1} onSelect={vi.fn()} onUnavailable={vi.fn()} controls={<button type="button">85%</button>} />)
    await waitFor(() => expect(mounted.updates.length).toBeGreaterThan(0))
    expect(mounted.opts?.podCount).toBe(2)
    expect(mounted.updates.at(-1)).toMatchObject({ waterPct: 60, lightLevel: 70, selected: 1, hovered: null })
    expect(screen.getByRole('button', { name: '85%' })).toBeTruthy()
    expect(screen.getByText('Ready to harvest')).toBeTruthy()
    expect(screen.getByText('Click a pod · drag to turn · ⌘-scroll to zoom')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
  })

  it('leaves the legend out when asked, keeping the hint', async () => {
    render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} legend={false} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(screen.queryByText('Ready to harvest')).toBeNull()
    expect(screen.getByText('Click a pod · drag to turn · ⌘-scroll to zoom')).toBeTruthy()
  })

  it('previews the hovered pod\'s callout in place of the picked one\'s, and names a part only where it has a control', async () => {
    const onPart = vi.fn()
    const { rerender } = render(<TowerView pods={pods} waterPct={null} lightLevel={0} selected={2} onSelect={vi.fn()} podAction={<a href="/grow">Edit on Grow</a>} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('Pod 2')
    act(() => mounted.opts?.onHover({ kind: 'pod', slot: 1 }))
    act(() => mounted.opts?.onRender?.())
    expect(mounted.updates.at(-1)?.hovered).toBe(1)
    // One callout at a time, without the picked pod's link; no separate hover card.
    expect(screen.getAllByRole('group').map(g => g.getAttribute('aria-label'))).toEqual(['Pod 1'])
    expect(screen.getByRole('group').dataset.state).toBe('hover')
    expect(screen.getByRole('group').textContent).toContain('Click to pin')
    expect(screen.queryByText('Edit on Grow')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    act(() => mounted.opts?.onHover(null))
    expect(screen.getByRole('group', { name: 'Pod 2' }).textContent).toContain('Edit on Grow')
    act(() => mounted.opts?.onHover({ kind: 'part', part: 'light' }))
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onPart={onPart} partLabels={{ light: 'Grow light · off' }} onUnavailable={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toBe('Grow light · offClick to adjust')
  })

  it('pins a callout to the picked pod, follows it each frame, and puts the status chips top right', async () => {
    const trended = [{ ...pods[0], ageDays: 18.7, verdict: 'growing' as const, recent: [0.3, 0.36, 0.42], notes: 'pinch tops' }, pods[1]]
    const onClose = vi.fn()
    const { rerender } = render(<TowerView pods={trended} waterPct={null} lightLevel={0} selected={1} onSelect={vi.fn()} onClose={onClose} onUnavailable={vi.fn()} status={<button type="button">Day 19</button>} podAction={<a href="/grow?pod=1">Edit on Grow</a>} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(screen.getByRole('button', { name: 'Day 19' })).toBeTruthy()
    expect(screen.queryByTestId('pod-callout')).toBeNull()
    mounted.at = { x: 120.4, y: 300 }
    act(() => mounted.opts?.onRender?.())
    const callout = screen.getByRole('group', { name: 'Pod 1' })
    expect(callout.textContent).toBe('Pod 1BasilGrowingEdit on Grow')
    expect(callout.dataset.state).toBe('pinned')
    fireEvent.click(screen.getByRole('button', { name: 'Close pod 1' }))
    expect(onClose).toHaveBeenCalled()
    expect(callout.previousElementSibling?.querySelector('circle')?.getAttribute('cx')).toBe('120')
    // The picked pod's hover adds nothing over its callout.
    act(() => mounted.opts?.onHover({ kind: 'pod', slot: 1 }))
    expect(screen.queryByRole('status')).toBeNull()
    mounted.at = null
    act(() => mounted.opts?.onRender?.())
    expect(screen.queryByTestId('pod-callout')).toBeNull()
    act(() => mounted.opts?.onHover(null))
    mounted.at = { x: 50, y: 60 }
    rerender(<TowerView pods={trended} waterPct={null} lightLevel={0} selected={null} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    act(() => mounted.opts?.onRender?.())
    expect(screen.queryByTestId('pod-callout')).toBeNull()
  })

  it('names a planned pod as planned, with why it sits there', async () => {
    const planned = [{ slot: 1, status: 'seeded' as const, plant: 'Basil', planned: true, harvest: { state: 'unknown' as const, window: null, cover: null, targetCover: 0, daysToReady: null, daysLeft: null, reason: 'Planned: medium light, its ideal zone.' } }]
    render(<TowerView pods={planned} waterPct={null} lightLevel={100} zones selected={1} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 120, y: 300 }
    act(() => mounted.opts?.onRender?.())
    const callout = screen.getByRole('group', { name: 'Pod 1' })
    expect(callout.textContent).toContain('BasilPlanned')
    expect(callout.textContent).toContain('Planned: medium light, its ideal zone.')
    expect(callout.textContent).not.toContain('Seeded')
  })

  it('says how many sprouts to keep on a pod’s callout when given it', async () => {
    const pods = [{ slot: 1, status: 'seeded' as const, plant: 'Basil' }, { slot: 2, status: 'empty' as const, plant: null }]
    const thin = (slot: number) => slot === 1 ? 'Keep 3 sprouts' : undefined
    const { rerender } = render(<TowerView pods={pods} waterPct={null} lightLevel={100} thin={thin} selected={1} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 120, y: 300 }
    act(() => mounted.opts?.onRender?.())
    expect(screen.getByTestId('callout-thin').textContent).toBe('Keep 3 sprouts')
    rerender(<TowerView pods={pods} waterPct={null} lightLevel={100} thin={thin} selected={2} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    act(() => mounted.opts?.onRender?.())
    expect(screen.queryByTestId('callout-thin')).toBeNull()
  })

  it('toggles the light zones, remembering the choice, with the model\'s legend and the pinned pod\'s zone and placement advice', async () => {
    localStorage.clear()
    const mint = [{ slot: 1, status: 'growing' as const, plant: 'Mint' }, { slot: 2, status: 'empty' as const, plant: null }]
    const { unmount } = render(<TowerView pods={mint} waterPct={null} lightLevel={0} selected={1} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    expect(screen.queryByTestId('callout-zone')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Light zones' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(mounted.updates.at(-1)?.zones).toBe(true)
    expect(screen.getByTestId('zone-legend').textContent).toContain('Gardyn Studio')
    expect(screen.getByTestId('zone-legend').textContent).toContain('Low light · Lower left and upper right pods')
    expect(screen.queryByText('Ready to harvest')).toBeNull()
    expect(screen.getByTestId('callout-zone').textContent).toBe('Medium light')
    expect(screen.getByRole('group', { name: 'Pod 1' }).textContent).toContain('Mint grows best in low light; this pod gets medium, more than it needs. Free pods that suit it: 2.')
    expect(localStorage.getItem('seedypod.lightZones')).toBe('on')
    unmount()
    render(<TowerView pods={mint} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(screen.getByRole('button', { name: 'Light zones' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Light zones' }))
    expect(localStorage.getItem('seedypod.lightZones')).toBe('off')
    expect(screen.queryByTestId('zone-legend')).toBeNull()
  })

  it('holds the zones on or off when told to, with no toggle and whatever this browser chose', async () => {
    localStorage.setItem('seedypod.lightZones', 'off')
    const { unmount } = render(<TowerView pods={pods} waterPct={null} lightLevel={0} zones onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Light zones' })).toBeNull()
    expect(screen.getByTestId('zone-legend')).toBeTruthy()
    await waitFor(() => expect(mounted.updates.at(-1)?.zones).toBe(true))
    unmount()
    localStorage.setItem('seedypod.lightZones', 'on')
    render(<TowerView pods={pods} waterPct={null} lightLevel={0} zones={false} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Light zones' })).toBeNull()
    expect(screen.queryByTestId('zone-legend')).toBeNull()
    await waitFor(() => expect(mounted.updates.at(-1)?.zones).toBe(false))
    localStorage.clear()
  })

  it('puts the aside down the right', async () => {
    render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} aside={<section aria-label="Cycle">Day 19</section>} />)
    await waitFor(() => expect(mounted.opts).not.toBeNull())
    expect(screen.getByRole('region', { name: 'Cycle' }).parentElement?.style.width).toBe('300px')
    expect(mounted.opts?.reserveRight?.(1200)).toBe(324)
    expect(mounted.opts?.reserveRight?.(800)).toBe(0)
  })

  it('flags pods to harvest or see to before they are picked, and picks one from its flag', async () => {
    const onSelect = vi.fn()
    const flagged = [{ slot: 1, status: 'harvest' as const, plant: 'Chard' }, { slot: 2, status: 'attention' as const, plant: 'Kale' }, { slot: 3, status: 'growing' as const, plant: 'Basil' }]
    const { rerender } = render(<TowerView pods={flagged} waterPct={null} lightLevel={0} onSelect={onSelect} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    const harvest = screen.getByRole('button', { name: 'Pod 1: Ready to harvest' })
    expect(harvest.style.left).toBe('222px')
    expect(screen.getByRole('button', { name: 'Pod 2: Needs attention' }).querySelector('.motion-safe\\:animate-ping')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Pod 3/ })).toBeNull()
    act(() => harvest.click())
    expect(onSelect).toHaveBeenCalledWith(1)
    expect(harvest.getAttribute('aria-pressed')).toBe('false')
    // Picked, the flag stays, ringed, and the callout leads from it rather than the collar.
    rerender(<TowerView pods={flagged} waterPct={null} lightLevel={0} selected={2} onSelect={onSelect} onUnavailable={vi.fn()} />)
    act(() => mounted.opts?.onRender?.())
    const attention = screen.getByRole('button', { name: 'Pod 2: Needs attention' })
    expect(attention.getAttribute('aria-pressed')).toBe('true')
    expect(attention.className).toContain('outline')
    expect(attention.querySelector('.motion-safe\\:animate-ping')).toBeNull()
    const callout = screen.getByRole('group', { name: 'Pod 2' })
    expect(callout.textContent).toContain('Needs attention')
    expect(callout.previousElementSibling?.querySelector('polyline')?.getAttribute('points')).toMatch(/^222,278 /)
    expect(callout.previousElementSibling?.querySelector('circle')).toBeNull()
  })

  it('flags a pod the harvest outlook calls ready, though its status is still growing', async () => {
    const ready = [{ slot: 1, status: 'growing' as const, plant: 'Chard', harvest: { state: 'ready' as const, window: null, cover: 0.5, targetCover: 0.4, daysToReady: 0, daysLeft: null, reason: '' } }]
    render(<TowerView pods={ready} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    expect(screen.getByRole('button', { name: 'Pod 1: Ready to harvest' })).toBeTruthy()
  })

  it('flags a pod the cameras see empty quietly, and says so in its callout', async () => {
    const seen = [{ slot: 1, status: 'attention' as const, plant: 'Kale', seenEmpty: true }]
    const { rerender } = render(<TowerView pods={seen} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    const flag = screen.getByRole('button', { name: 'Pod 1: Cameras see this pod empty' })
    expect(flag.style.background).toBe('var(--text-3)')
    // Not the pulse a pod that needs attention gets.
    expect(flag.querySelector('.motion-safe\\:animate-ping')).toBeNull()
    rerender(<TowerView pods={seen} waterPct={null} lightLevel={0} selected={1} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    act(() => mounted.opts?.onRender?.())
    expect(screen.getByRole('group', { name: 'Pod 1' }).textContent).toContain('Cameras see this pod empty.')
  })

  it('marks a pod its plant’s light doesn’t suit, saying why on hover, and leaves it free to pick and swap', async () => {
    const onSelect = vi.fn()
    const onSwap = vi.fn()
    const planted = [{ slot: 1, status: 'growing' as const, plant: 'Tokyo Bekana' }, { slot: 2, status: 'growing' as const, plant: 'Basil' }]
    const offZone = (slot: number) => (slot === 1 ? 'Low light; Tokyo Bekana wants high' : undefined)
    const { rerender } = render(<TowerView pods={planted} waterPct={null} lightLevel={0} onSelect={onSelect} onSwap={onSwap} offZone={offZone} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    const mark = screen.getByRole('img', { name: 'Pod 1: Low light; Tokyo Bekana wants high' })
    expect(mark.getAttribute('title')).toBe('Low light; Tokyo Bekana wants high')
    expect(mark.style.left).toBe('178px')
    expect(screen.queryByRole('img', { name: /Pod 2/ })).toBeNull()
    // No flag, no dialog: picking and swapping go on as before.
    expect(screen.queryByRole('button', { name: /Pod 1/ })).toBeNull()
    act(() => mounted.opts?.onSelect({ kind: 'pod', slot: 1 }))
    expect(onSelect).toHaveBeenCalledWith(1)
    act(() => mounted.opts?.onDrop?.(1, 2))
    expect(onSwap).toHaveBeenCalledWith(1, 2)
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(<TowerView pods={planted} waterPct={null} lightLevel={0} onSelect={onSelect} onUnavailable={vi.fn()} />)
    act(() => mounted.opts?.onRender?.())
    expect(screen.queryByRole('img', { name: /Pod 1/ })).toBeNull()
  })

  it('passes pod clicks to onSelect and part clicks to onPart', async () => {
    const onSelect = vi.fn()
    const onPart = vi.fn()
    render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={onSelect} onPart={onPart} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(mounted.opts).not.toBeNull())
    mounted.opts?.onSelect({ kind: 'pod', slot: 2 })
    mounted.opts?.onSelect({ kind: 'part', part: 'tank' })
    expect(onSelect).toHaveBeenCalledWith(2)
    expect(onPart).toHaveBeenCalledWith('tank')
  })

  it('carries a pod onto another when it can swap, ringing and naming the pod under it, and turns otherwise', async () => {
    const onSwap = vi.fn()
    const { rerender } = render(<TowerView pods={pods} waterPct={null} lightLevel={0} selected={1} onSelect={vi.fn()} onSwap={onSwap} podAction={<a href="/grow">Edit on Grow</a>} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(screen.queryByText('Loading the tower…')).toBeNull())
    expect(mounted.opts?.carryPods?.()).toBe(true)
    expect(screen.getByText('Click a pod · drag one onto another to swap · drag around it to turn · ⌘-scroll to zoom')).toBeTruthy()
    mounted.at = { x: 200, y: 300 }
    act(() => mounted.opts?.onRender?.())
    expect(screen.getByRole('group', { name: 'Pod 1' }).dataset.state).toBe('pinned')

    // Lifted over nothing: no callout, the picked pod's included.
    act(() => mounted.opts?.onCarry?.({ from: 1, over: null }))
    expect(mounted.updates.at(-1)?.hovered).toBeNull()
    expect(screen.queryByTestId('pod-callout')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Moving pod 1 · BasilDrop on another pod to swap')
    expect(screen.getByRole('status').querySelector('[data-testid="plant-thumb"]')).toBeTruthy()

    act(() => mounted.opts?.onCarry?.({ from: 1, over: 2 }))
    act(() => mounted.opts?.onRender?.())
    expect(mounted.updates.at(-1)?.hovered).toBe(2)
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('Pod 2')
    expect(screen.getByRole('group').textContent).toContain('Drop to swap with pod 1')
    expect(screen.getByRole('status').textContent).toBe('Moving pod 1 · BasilDrop to swap with pod 2')

    // Over the picked pod, its callout shows as a drop target, without its link.
    act(() => mounted.opts?.onCarry?.({ from: 2, over: 1 }))
    expect(screen.getByRole('group', { name: 'Pod 1' }).dataset.state).toBe('hover')
    expect(screen.queryByText('Edit on Grow')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Moving pod 2Drop to swap with pod 1')
    expect(screen.getByRole('status').querySelector('[data-testid="plant-thumb"]')).toBeNull()

    act(() => mounted.opts?.onDrop?.(2, 1))
    act(() => mounted.opts?.onCarry?.(null))
    expect(onSwap).toHaveBeenCalledWith(2, 1)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('group', { name: 'Pod 1' }).dataset.state).toBe('pinned')

    rerender(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    expect(mounted.opts?.carryPods?.()).toBe(false)
    act(() => mounted.opts?.onDrop?.(1, 2))
    expect(onSwap).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Click a pod · drag to turn · ⌘-scroll to zoom')).toBeTruthy()
  })

  describe('near the viewport', () => {
    const io: { report: (near: boolean) => void, margin: string, disconnects: number } = { report: () => {}, margin: '', disconnects: 0 }
    beforeEach(() => {
      Object.assign(io, { margin: '', disconnects: 0 })
      vi.stubGlobal('IntersectionObserver', class {
        constructor(cb: (e: Array<{ isIntersecting: boolean }>) => void, o: IntersectionObserverInit) {
          io.report = near => cb([{ isIntersecting: near }])
          io.margin = o.rootMargin ?? ''
        }

        observe() {}
        disconnect() {
          io.disconnects++
        }
      })
    })
    const tower = () => <TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />
    const flush = () => act(() => new Promise<void>(r => setTimeout(r, 20)))

    it('shows the wireframe and leaves three.js alone while the tower is out of reach', async () => {
      render(tower())
      io.report(false)
      await flush()
      expect(screen.getByTestId('tower-wireframe')).toBeTruthy()
      expect(mounted.opts).toBeNull()
      expect(io.margin).toBe('300px')
    })

    it('loads the tower once it nears the viewport, and stops watching', async () => {
      render(tower())
      act(() => io.report(true))
      await waitFor(() => expect(mounted.opts).not.toBeNull())
      expect(io.disconnects).toBe(1)
    })

    it('stops watching when it leaves the page first', () => {
      const { unmount } = render(tower())
      unmount()
      expect(io.disconnects).toBe(1)
    })
  })

  it('gives up without WebGL, or when the renderer fails, and disposes on unmount', async () => {
    const off = vi.fn()
    vi.stubGlobal('WebGLRenderingContext', undefined)
    const a = render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={off} />)
    expect(off).toHaveBeenCalled()
    a.unmount()
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {})
    mounted.fail = true
    const failed = vi.fn()
    render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={failed} />)
    await waitFor(() => expect(failed).toHaveBeenCalled())
    mounted.fail = false
    cleanup()
    const b = render(<TowerView pods={pods} waterPct={null} lightLevel={0} onSelect={vi.fn()} onUnavailable={vi.fn()} />)
    await waitFor(() => expect(mounted.opts).not.toBeNull())
    b.unmount()
    expect(mounted.disposed).toBe(1)
  })
})

describe('PodCallout', () => {
  const box = () => screen.getByTestId('pod-callout').style
  const card = () => screen.getByTestId('pod-callout')
  const now = new Date('2026-03-01T12:00:00Z')
  const harvest = (o: Partial<PodHarvest> = {}): PodHarvest => ({ state: 'growing', window: null, cover: 0.3, targetCover: 0.4, daysToReady: null, daysLeft: null, reason: '', ...o })

  it('sits outward from the tower, above the pod, and flips when that side has no room', () => {
    const pod = { slot: 4, status: 'attention' as const, plant: 'Kale', green: 0.2 }
    const { rerender } = render(<PodCallout pod={pod} at={{ x: 600, y: 400 }} width={1200} height={800} />)
    // Right of centre: the line runs from the flag up and right, and the card starts where it ends.
    expect(document.querySelector('polyline')?.getAttribute('points')).toBe('622,378 658,330 746,330')
    expect([box().left, box().top]).toEqual(['746px', '308px'])
    // No room on the right: it sits to the left, anchored by its right edge.
    rerender(<PodCallout pod={pod} at={{ x: 900, y: 400 }} width={1000} height={800} />)
    expect(document.querySelector('polyline')?.getAttribute('points')).toBe('922,378 886,330 798,330')
    expect([box().right, box().left]).toEqual(['202px', ''])
    // Near the top, the line runs down so the card clears the chips.
    rerender(<PodCallout pod={pod} at={{ x: 300, y: 80 }} width={1000} height={800} />)
    expect(document.querySelector('polyline')?.getAttribute('points')).toBe('322,58 358,106 446,106')
  })

  it('keeps clear of a panel on the right, centring on the tower in what is left', () => {
    const pod = { slot: 4, status: 'growing' as const, plant: 'Kale' }
    // 560 is right of the whole view's centre but left of the room beside a 324px panel.
    render(<PodCallout pod={pod} at={{ x: 560, y: 400 }} width={1200} height={800} reserve={324} />)
    expect(document.querySelector('polyline')?.getAttribute('points')).toBe('560,400 524,352 436,352')
  })

  it('leads with the harvest timeline when there is a window (1b): the state in colour, then why', () => {
    const pod = { slot: 2, status: 'growing' as const, plant: 'Arugula', ageDays: 19, harvest: harvest({ state: 'ready', window: { start: 17, end: 25, source: 'profile' }, cover: 0.43, daysLeft: 6, reason: 'Best within 6 d. Leaf cover 43%, above the 40% target.' }) }
    const { rerender } = render(<PodCallout pod={pod} at={{ x: 600, y: 400 }} width={1000} height={800} action={<button type="button">Mark harvested</button>} />)
    expect(card().dataset.state).toBe('pinned')
    expect(card().textContent).toBe('Pod 2ArugulaReady to harvestseeded17 d25 dBest within 6 d. Leaf cover 43%, above the 40% target.Mark harvested')
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Day 19; harvest window 17–25 days')
    // Today sits 19 days into a scale that ends with the window (25 d).
    expect(Number.parseFloat(screen.getByTestId('timeline-today').style.left)).toBeCloseTo((19 / 25) * 100, 6)
    expect(screen.getByText('Ready to harvest').getAttribute('style')).toContain('var(--pod-ready)')
    // The plant name stays neutral; the state carries the colour.
    expect(screen.getByText('Arugula').className).toContain('text-fg')
    // A camera estimate reads as approximate, and attention leads with the problem.
    rerender(<PodCallout pod={{ ...pod, status: 'attention', notes: 'Leaf yellowing seen on camera.', harvest: harvest({ window: { start: 24.4, end: 31.4, source: 'camera' }, cover: 0.22, targetCover: 0.3 }) }} at={{ x: 600, y: 400 }} width={1000} height={800} />)
    expect(card().textContent).toBe('Pod 2ArugulaNeeds attentionseeded~24 d~31 dLeaf yellowing seen on camera. Leaf cover 22%, behind the 30% target.')
    // No close button without onClose.
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('hovered, shows only the header and state with its timing, and offers the click to pin', () => {
    const soon = { slot: 11, status: 'growing' as const, plant: 'Basil', statusSince: '2026-02-27T08:00:00Z', harvest: harvest({ state: 'soon', daysToReady: 4.6, cover: 0.22, targetCover: 0.3, reason: 'About 5 d to go.' }) }
    const { rerender } = render(<PodCallout pod={soon} at={{ x: 600, y: 400 }} width={1000} height={800} now={now} pinned={false} onClose={vi.fn()} action={<button type="button">Growth history</button>} />)
    expect(card().dataset.state).toBe('hover')
    expect(card().textContent).toBe('Pod 11BasilHarvest soon· harvest in ~5 dClick to pin')
    // A ready pod says how long it has been ready.
    rerender(<PodCallout pod={{ ...soon, status: 'harvest', harvest: null }} at={{ x: 600, y: 400 }} width={1000} height={800} now={now} pinned={false} />)
    expect(card().textContent).toBe('Pod 11BasilReady to harvest· 2 dClick to pin')
  })

  it('leads with a still of the plant at its stage, and a plain ring for an empty pod', () => {
    const { rerender } = render(<PodCallout pod={{ slot: 3, status: 'growing', plant: 'Basil' }} at={{ x: 600, y: 400 }} width={1000} height={800} />)
    const thumb = () => card().querySelector<HTMLElement>('[data-testid="plant-thumb"]')
    expect(thumb()?.style.width).toBe('40px')
    expect(thumb()?.dataset.kind).not.toBe('empty')
    rerender(<PodCallout pod={{ slot: 3, status: 'empty', plant: null }} at={{ x: 600, y: 400 }} width={1000} height={800} />)
    expect(thumb()?.dataset.kind).toBe('empty')
  })

  it('pinned without a window, gives the leaf cover against its target as the reason', () => {
    const pod = { slot: 11, status: 'growing' as const, plant: 'Basil', green: 0.22, harvest: harvest({ cover: 0.22, targetCover: 0.3 }) }
    render(<PodCallout pod={pod} at={{ x: 600, y: 400 }} width={1000} height={800} now={now} />)
    expect(card().textContent).toBe('Pod 11BasilGrowingLeaf cover 22%, behind the 30% target.')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('leaves out what it does not know: an empty pod, a pod with no outlook', () => {
    const { rerender } = render(<PodCallout pod={{ slot: 9, status: 'empty', plant: null, statusSince: '2026-02-27T08:00:00Z' }} at={{ x: 100, y: 400 }} width={1000} height={800} now={now} />)
    expect(card().textContent).toBe('Pod 9EmptyEmpty')
    rerender(<PodCallout pod={{ slot: 9, status: 'seeded', plant: 'Mint', ageDays: 2.9 }} at={{ x: 100, y: 400 }} width={1000} height={800} />)
    expect(card().textContent).toBe('Pod 9MintSeeded')
  })
})
