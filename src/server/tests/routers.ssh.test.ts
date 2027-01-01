import { expect, it, vi } from 'vitest'
import { SimHal } from '../../hardware/sim'
import { MemoryStore } from '../../store/memory'
import { createCore } from '../bootstrap'
import { sshRouter } from '../routers/ssh'
import { createCallerFactory } from '../trpc'

it('has no key upload and refuses scans without an idle pump', async () => {
  const hal = new SimHal({ tickMs: 0 })
  const { ctx } = createCore({ hal, store: new MemoryStore(), version: 'test' })
  const caller = createCallerFactory(sshRouter)(ctx)
  expect(await caller.status()).toEqual({ state: 'unavailable' })
  await expect(caller.change('begin')).rejects.toThrow()
  const ssh = vi.fn(async () => ({ state: 'off' as const }))
  ctx.ssh = ssh
  // @ts-expect-error The wire schema must reject arbitrary input too.
  await expect(caller.change({ action: 'scan', key: 'ssh-ed25519' })).rejects.toThrow()
  const snap = hal.snapshot()
  vi.spyOn(hal, 'snapshot').mockReturnValue({ ...snap, actuators: {} })
  await expect(caller.change('scan')).rejects.toThrow(/idle pump/)
  expect(ssh).not.toHaveBeenCalled()
  vi.mocked(hal.snapshot).mockReturnValue(snap)
  await caller.change('scan')
  expect(ssh).toHaveBeenCalledWith('scan')
  await caller.change('stop')
  expect(ssh).toHaveBeenCalledWith('stop')
  ssh.mockRejectedValue(new Error('private details'))
  await expect(caller.change('scan')).rejects.toThrow(/No login confirmed/)
  await expect(caller.change('begin')).rejects.toThrow(/Could not change/)
})
