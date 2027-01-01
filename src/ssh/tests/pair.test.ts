import { generateKeyPairSync } from 'node:crypto'
import { encode } from 'jpeg-js'
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'
import { scan } from '../scan'
import { parseStatus } from '../client'

const nonce = '0123456789abcdef01234567'
const raw = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)
const key = 'ssh-ed25519 ' + Buffer.concat([Buffer.from('0000000b7373682d6564323535313900000020', 'hex'), raw]).toString('base64')

function frame(payload: string) {
  const { modules } = QRCode.create(payload)
  const width = (modules.size + 8) * 6
  const data = Buffer.alloc(width * width * 4, 255)
  for (let y = 24; y < width - 24; y++) {
    for (let x = 24; x < width - 24; x++) {
      const i = (y * width + x) * 4
      if (modules.get(Math.floor(y / 6) - 4, Math.floor(x / 6) - 4)) data.fill(0, i, i + 3)
    }
  }
  return encode({ data, width, height: width }, 85).data
}

describe('temporary SSH', () => {
  it('accepts only the exact public key shown for the current pairing window', () => {
    const jpg = frame('seedypod-ssh:' + nonce + ':' + key)
    expect(scan(jpg, nonce)).toBe(key)
    expect(scan(jpg, 'f'.repeat(24))).toBeNull()
    expect(scan(jpg, '')).toBeNull()
    for (const bad of [key + '\n' + key, key + ' comment', 'not a key', 'restrict ' + key]) {
      expect(scan(frame('seedypod-ssh:' + nonce + ':' + bad), nonce)).toBeNull()
    }
  })

  it('reports a challenge or fingerprints and rejects malformed status', () => {
    const fp = 'SHA256:' + 'a'.repeat(43)
    expect(parseStatus('off')).toEqual({ state: 'off' })
    expect(parseStatus('pending 100 ' + nonce)).toEqual({ state: 'pending', until: 100000, nonce })
    expect(parseStatus('active 100 ' + fp + ' ' + fp)).toEqual({ state: 'active', until: 100000, key: fp, host: fp })
    expect(() => parseStatus('active 100')).toThrow()
  })
})
