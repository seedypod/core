import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'

const { get, read, scan } = vi.hoisted(() => ({ get: vi.fn(), read: vi.fn(), scan: vi.fn() }))
vi.mock('node:http', () => ({ get }))
vi.mock('node:fs', () => ({ readFileSync: read }))
vi.mock('../scan', () => ({ scan }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

async function camera() {
  const request = new EventEmitter()
  const write = vi.fn()
  const exit = vi.fn(() => {
    throw new Error('camera failed')
  })
  vi.stubGlobal('process', { ...process, argv: ['node', 'camera', 'nonce', '990'], stdout: { write }, exit })
  read.mockReturnValue('header\n  1: 0100007F:0BB9 0100007F:C001 01 0 0 0 990')
  get.mockReturnValue(request)
  await import('../camera')
  expect(get.mock.calls[0][0]).toBe('http://127.0.0.1:3001/camera/upper.jpg')
  const response = Object.assign(new EventEmitter(), { socket: { localPort: 49153 }, statusCode: 200 })
  return { request, response, receive: () => get.mock.calls[0][2](response), write }
}

it('checks the HAL socket and decodes the complete still with the current challenge', async () => {
  const { receive, response, write } = await camera()
  scan.mockReturnValue('paired key')
  receive()
  response.emit('data', Buffer.from('first'))
  response.emit('data', Buffer.from('last'))
  expect(write).not.toHaveBeenCalled()
  response.emit('end')
  expect(read).toHaveBeenCalledWith('/proc/net/tcp', 'utf8')
  expect(scan).toHaveBeenCalledWith(Buffer.from('firstlast'), 'nonce')
  expect(write).toHaveBeenCalledWith('paired key')
})

it.each(['wrong uid', 'wrong socket', 'redirect', 'missing port', 'oversize', 'no QR', 'timeout'])('rejects %s without printing a key', async (reason) => {
  const { receive, response, request, write } = await camera()
  if (reason === 'wrong uid') read.mockReturnValue('1: 0100007F:0BB9 0100007F:C001 01 0 0 0 991')
  if (reason === 'wrong socket') response.socket.localPort++
  if (reason === 'missing port') response.socket.localPort = 0
  if (reason === 'redirect') response.statusCode = 302
  expect(() => {
    if (reason === 'timeout') request.emit('error', new Error())
    receive()
    if (reason === 'oversize') response.emit('data', Buffer.alloc(4_000_001))
    response.emit('end')
  }).toThrow('camera failed')
  expect(scan).toHaveBeenCalledTimes(reason === 'no QR' ? 1 : 0)
  expect(write).not.toHaveBeenCalled()
})
