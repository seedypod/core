import { expect, it, vi } from 'vitest'
import { parseStatus, sshAccess } from '../client'

const { exists, exec } = vi.hoisted(() => ({ exists: vi.fn(), exec: vi.fn() }))
vi.mock('node:fs', () => ({ existsSync: exists }))
vi.mock('node:child_process', () => ({ execFile: exec }))

it('stays unavailable without the installed helper', async () => {
  exists.mockReturnValue(false)
  expect(await sshAccess('begin')).toEqual({ state: 'unavailable' })
  expect(exec).not.toHaveBeenCalled()
})

it('uses fixed helper arguments and returns fresh status after a change', async () => {
  exists.mockReturnValue(true)
  exec.mockImplementation((_cmd, _args, _opts, done) => done(null, { stdout: 'off\n' }))
  expect(await sshAccess('stop')).toEqual({ state: 'off' })
  expect(await sshAccess('status')).toEqual({ state: 'off' })
  expect(exec.mock.calls.map(([cmd, args]) => [cmd, ...args])).toEqual(
    ['stop', 'status', 'status'].map(op => ['/usr/bin/sudo', '-n', '/usr/local/sbin/seedypod-ssh', op]),
  )
  expect(() => parseStatus('pending invalid')).toThrow('Missing expiry')
})
