// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { topOffLine, WaterQuality } from '../WaterQuality'

const { data } = vi.hoisted(() => ({ data: new Map<string, unknown>() }))
vi.mock('@/src/utils/trpc', () => ({
  trpc: {
    devices: { list: { useQuery: () => ({ data: data.get('devices') }) } },
    externalSources: { list: { useQuery: () => ({ data: data.get('sources') }) } },
    tank: { topOff: { useQuery: () => ({ data: data.get('topOff') }) } },
  },
}))
vi.mock('@/src/components/Sensors/WaterQualityHistory', () => ({
  WaterQualityHistory: ({ ids, hours }: { ids: string[], hours: number }) => <div data-testid="history">{`${ids.join(',')} over ${hours}h`}</div>,
}))

afterEach(() => {
  cleanup()
  data.clear()
})

const box = (sensors: string[], revokedAt: string | null = null) => ({ revokedAt, sensors })

const props = { open: true, onOpenChange: vi.fn(), hours: '24' as const, onHours: vi.fn(), available: [] }

describe('WaterQuality', () => {
  it('loads history only when expanded and uses the shared range', () => {
    data.set('devices', { sensors: [], addable: [] })
    data.set('sources', [box(['ph', 'ec'])])
    const { rerender } = render(<WaterQuality {...props} open={false} />)
    const toggle = screen.getByRole('button', { name: 'Water quality', expanded: false })
    expect(screen.queryByTestId('history')).toBeNull()
    fireEvent.click(toggle)
    expect(props.onOpenChange).toHaveBeenCalledWith(true)
    rerender(<WaterQuality {...props} />)
    expect(screen.getByTestId('history').textContent).toBe('ph,ec over 24h')
    fireEvent.click(screen.getByRole('tab', { name: '7d' }))
    expect(props.onHours).toHaveBeenCalledWith('168')
    rerender(<WaterQuality {...props} hours="168" />)
    expect(screen.getByTestId('history').textContent).toBe('ph,ec over 168h')
    fireEvent.click(screen.getByRole('button', { name: 'Water quality', expanded: true }))
    expect(props.onOpenChange).toHaveBeenLastCalledWith(false)
  })

  it('says a top-off was detected and is settling, then where it settled, and nothing without one', () => {
    data.set('devices', { sensors: [], addable: [] })
    data.set('sources', [box(['ph', 'ec'])])
    const { rerender } = render(<WaterQuality {...props} />)
    expect(screen.queryByTestId('top-off')).toBeNull()
    const now = new Date()
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 2).toISOString()
    const settledAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 14).toISOString()
    data.set('topOff', { at, before: 3.07, after: 2.5, settledAt: null })
    rerender(<WaterQuality {...props} open={false} />)
    expect(screen.getByTestId('top-off').textContent).toBe('Top-off detected, settling. Today 00:02: EC 3.07 → 2.50 mS/cm so far. No trend or alert is taken from pH or EC until the tank has mixed.')
    data.set('topOff', { at, before: 3.07, after: 2.52, settledAt })
    rerender(<WaterQuality {...props} open={false} />)
    expect(screen.getByTestId('top-off').textContent).toBe('Top-off detected. Today 00:02: EC 3.07 → 2.52 mS/cm, settled by Today 00:14. Trends and averages of pH and EC count from there.')
    expect(topOffLine({ at, before: 1, after: 0.9, settledAt: null }, now)).toMatch(/^Top-off detected, settling\. Today 00:02: EC 1\.00 → 0\.90 mS\/cm so far\./)
  })

  it('keeps the chart of a source that was revoked, and charts only what was posted', () => {
    data.set('devices', { sensors: [], addable: [] })
    data.set('sources', [box(['ec'], '2026-12-18T00:00:00.000Z')])
    render(<WaterQuality {...props} />)
    expect(screen.getByTestId('history').textContent).toBe('ec over 24h')
  })

  it('charts a ready local probe once even if a source also posts it', () => {
    data.set('devices', { sensors: [{ status: 'ready', ids: ['ph'] }, { status: 'absent', ids: ['ec'] }], addable: [] })
    const { rerender } = render(<WaterQuality {...props} />)
    expect(screen.getByTestId('history').textContent).toBe('ph over 24h')
    data.set('sources', [box(['ph', 'ec'])])
    rerender(<WaterQuality {...props} />)
    expect(screen.getByTestId('history').textContent).toBe('ph,ec over 24h')
  })

  it('uses current readings before the device inventory is known', () => {
    render(<WaterQuality {...props} available={['ph', 'water_temp']} />)
    expect(screen.getByTestId('history').textContent).toBe('ph over 24h')
  })

  it('shows nothing without pH or EC', () => {
    data.set('devices', { sensors: [], addable: [] })
    const { container, rerender } = render(<WaterQuality {...props} />)
    expect(container.innerHTML).toBe('')
    data.set('sources', [box(['water_temp'])])
    rerender(<WaterQuality {...props} />)
    expect(container.innerHTML).toBe('')
  })
})
