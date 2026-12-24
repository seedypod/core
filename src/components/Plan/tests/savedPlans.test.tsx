// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { physicalChanges, type SavedPlan } from '../planSummary'
import { SavedPlans, UNDO_MS } from '../SavedPlans'

const ids = ['basil', 'italian-parsley', 'chives', 'catnip', 'cilantro', 'green-bok-choy', 'kale', 'kale-lacinato', 'perpetual-spinach']
const order: SavedPlan = {
  id: 'order', name: 'Spring order', model: 'home', appliedAt: null,
  request: ids.map(plantId => ({ plantId, count: plantId === 'perpetual-spinach' ? 2 : 1 })),
  layout: {
    assignments: ids.slice(0, 4).map((plantId, i) => ({ slot: 25 + i, plantId, plantName: plantId })),
    unplaced: [{ plantId: 'kale', plantName: 'Kale' }, { plantId: 'perpetual-spinach', plantName: 'Perpetual Spinach' }],
  },
  sowing: [{ plantId: 'basil', sowOn: '2026-11-09' }, { plantId: 'italian-parsley', sowOn: '2026-11-09' }, { plantId: 'chives', sowOn: '2026-11-09' }, { plantId: 'catnip', sowOn: '2026-12-20' }],
  createdAt: '2026-11-09T08:00:00Z',
  updatedAt: '2026-11-09T08:00:00Z',
}
const catalog = [{ id: 'basil', name: 'Basil' }, { id: 'italian-parsley', name: 'Italian Parsley' }, { id: 'chives', name: 'Chives' }, { id: 'catnip', name: 'Catnip' }, { id: 'cilantro', name: 'Cilantro' }, { id: 'green-bok-choy', name: 'Green Bok Choy' }]

const props = () => ({ plans: [order], catalog, editing: null, onOpen: vi.fn(), onApply: vi.fn(), onRemove: vi.fn(), now: () => new Date('2026-11-09T12:00:00Z') })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('SavedPlans', () => {
  it('sums a plan up by plant name, with counts, unplaced in amber, and the rest behind "+N more"', () => {
    render(<SavedPlans {...props()} />)
    const card = within(screen.getByRole('group', { name: 'Spring order' }))
    expect(card.getByTestId('plan-meta').textContent).toMatch(/^Gardyn Home·4 of 30 pods·2 unplaced·Saved /)
    expect(card.getByText('2 unplaced').className).toContain('text-warn')
    const chips = () => card.getAllByRole('listitem').map(li => li.textContent)
    expect(chips()).toEqual(['Basil', 'Italian Parsley', 'Chives', 'Catnip', 'Cilantro', 'Green Bok Choy', '+3 more'])
    expect(card.getAllByTestId('plant-thumb')).toHaveLength(6)
    fireEvent.click(card.getByRole('button', { name: '+3 more' }))
    expect(chips().slice(6)).toEqual(['Kale', 'Kale Lacinato', 'Perpetual Spinach×2', 'Show fewer'])
    expect(chips().join(' ')).not.toMatch(/[a-z]-[a-z]/)
    fireEvent.click(card.getByRole('button', { name: 'Show fewer' }))
    expect(chips()).toHaveLength(7)
  })

  it('opens a plan in the planner, and marks the one being edited', () => {
    const p = props()
    const { rerender } = render(<SavedPlans {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open in planner' }))
    expect(p.onOpen).toHaveBeenCalledWith(order)
    rerender(<SavedPlans {...p} editing="order" />)
    expect(screen.getByText('editing')).toBeTruthy()
  })

  it('blocks a reviewed plan when a plant changes and sends the revision after review', () => {
    const p = props()
    const pods = [{ slot: 1, plant: 'Basil', status: 'growing', plantId: 'b1', updatedAt: 't' }]
    const { rerender } = render(<SavedPlans {...p} pods={pods} />)
    const apply = () => fireEvent.click(screen.getAllByRole('button', { name: 'Apply to tower' }).slice(-1)[0] as HTMLElement)
    apply()
    rerender(<SavedPlans {...p} pods={[{ ...pods[0] as typeof pods[number], plantId: 'b2' }]} />)
    expect(screen.getByRole('alert').textContent).toMatch(/Pods changed/)
    apply()
    expect(p.onApply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Cancel'))
    apply()
    apply()
    expect(p.onApply).toHaveBeenCalledWith('order', JSON.stringify([order.updatedAt, [['t', 'b2']]]))
  })

  it('reviews moves and removals before applying a replant', () => {
    const p = props()
    const plan = { ...order, layout: { ...order.layout, overrides: { replant: true } } }
    const pods = Array.from({ length: 30 }, (_, i) => ({ slot: i + 1, plant: i < 2 ? 'Basil' : null, status: i < 2 ? 'growing' : 'empty' }))
    render(<SavedPlans {...p} plans={[plan]} pods={pods} />)
    fireEvent.click(screen.getByRole('button', { name: 'Apply to tower' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText(/2 pods marked seeded today/)).toBeTruthy()
    expect(dialog.getByText(/1 pod kept for a later wave/)).toBeTruthy()
    expect(dialog.getByText('Basil · Pod 1 → 25')).toBeTruthy()
    expect(dialog.getByText('Pod 2 · Remove Basil')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(p.onApply).not.toHaveBeenCalled()
  })

  it('says what applying does before it applies', () => {
    const p = props()
    render(<SavedPlans {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Apply to tower' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Apply “Spring order” to your tower?')).toBeTruthy()
    expect(dialog.getByText('3 pods marked seeded today.')).toBeTruthy()
    expect(dialog.getByText(/^1 pod kept for a later wave with its sow date; you’ll get a reminder when each is due \(next .+\)\.$/)).toBeTruthy()
    expect(dialog.getByText('2 pods that didn’t fit are left out.')).toBeTruthy()
    expect(dialog.getByText('Pods the plan uses lose what they hold now; the rest stay as they are.')).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Apply to tower' }))
    expect(p.onApply).toHaveBeenCalledWith('order')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('takes a delete back with Undo, and otherwise removes the plan once the undo lapses', () => {
    const p = props()
    render(<SavedPlans {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Spring order' }))
    expect(screen.queryByRole('group', { name: 'Spring order' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    act(() => vi.advanceTimersByTime(UNDO_MS))
    expect(p.onRemove).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Spring order' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Delete Spring order' }))
    act(() => vi.advanceTimersByTime(UNDO_MS - 1))
    expect(p.onRemove).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(p.onRemove).toHaveBeenCalledWith('order')
    expect(screen.queryByText(/^Deleted/)).toBeNull()
  })

  it('removes a plan still waiting on its undo when the page closes', () => {
    const p = props()
    const { unmount } = render(<SavedPlans {...p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Spring order' }))
    unmount()
    expect(p.onRemove).toHaveBeenCalledWith('order')
  })

  it('says how to start when there are no plans', () => {
    render(<SavedPlans {...props()} plans={[]} />)
    expect(screen.getByText(/Pick plants above, then save a plan/)).toBeTruthy()
  })
})

it('only lists existing plants affected by the plan', () => {
  const pods = Array.from({ length: 30 }, (_, i) => ({ slot: i + 1, plant: i === 24 ? 'basil' : null, status: i === 24 || i === 0 ? 'growing' : 'empty' }))
  expect(physicalChanges(order, pods, catalog)).toEqual(['Pod 25 · basil → basil (replace record)'])
  expect(physicalChanges({ ...order, model: 'nursery' }, pods, catalog)).toEqual([])
  const replant = { ...order, layout: { ...order.layout, overrides: { replant: true } } }
  expect(physicalChanges(replant, pods, catalog)).toEqual(['Pod 1 · Remove Unnamed plant'])
})
