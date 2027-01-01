// Run in a disposable, unprivileged process, never on the care loop.
import jsQR from 'jsqr'
import { decode } from 'jpeg-js'

export function scan(bytes: Uint8Array, nonce: string): string | null {
  if (!/^[a-f0-9]{24}$/.test(nonce) || bytes.length > 4_000_000) return null
  const { data, width, height } = decode(bytes, { useTArray: true, maxMemoryUsageInMB: 64, maxResolutionInMP: 2 })
  const code = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width, height)
  const prefix = 'seedypod-ssh:' + nonce + ':ssh-ed25519 '
  if (!code?.data.startsWith(prefix)) return null
  const key = code.data.slice(prefix.length)
  // OpenSSH wire encoding: length-prefixed "ssh-ed25519" and exactly 32 bytes.
  if (!/^AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}$/.test(key) || key.length !== 68) return null
  if (!Buffer.from(key, 'base64').subarray(0, 19).equals(Buffer.from('0000000b7373682d6564323535313900000020', 'hex'))) return null
  return 'ssh-ed25519 ' + key
}
