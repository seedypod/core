import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { promisify } from 'node:util'

const helper = '/usr/local/sbin/seedypod-ssh'
const run = promisify(execFile)

export type Access = { state: 'unavailable' | 'off' }
  | { state: 'pending', until: number, nonce: string }
  | { state: 'active', until: number, key: string, host: string }
export type Action = 'status' | 'begin' | 'scan' | 'stop'

export function parseStatus(line: string): Access {
  const [state, expiry, key, host] = line.trim().split(' ')
  if (state === 'off') return { state }
  const until = Number(expiry) * 1000
  if (!Number.isSafeInteger(until)) throw new Error('Missing expiry')
  if (state === 'pending' && key && /^[a-f0-9]{24}$/.test(key)) return { state, until, nonce: key }
  const fingerprint = /^SHA256:[A-Za-z0-9+/]{43}$/
  if (state === 'active' && key && host && fingerprint.test(key) && fingerprint.test(host)) return { state, until, key, host }
  throw new Error('Invalid SSH helper response')
}

export async function sshAccess(action: Action): Promise<Access> {
  if (!existsSync(helper)) return { state: 'unavailable' }
  const invoke = (op: Action) => run('/usr/bin/sudo', ['-n', helper, op], { timeout: 35_000, maxBuffer: 1024 })
  if (action !== 'status') await invoke(action)
  return parseStatus((await invoke('status')).stdout)
}
