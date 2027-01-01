import { readFileSync } from 'node:fs'
import { get } from 'node:http'
import { scan } from './scan'

// Check the accepted socket, not just the listener. A different local service
// on the HAL port must never be able to supply an enrollment frame.
function fromHal(port: number, uid: string) {
  const client = '0100007F:' + port.toString(16).toUpperCase().padStart(4, '0')
  return readFileSync('/proc/net/tcp', 'utf8').split('\n').some((row) => {
    const fields = row.trim().split(/\s+/)
    return fields[1] === '0100007F:0BB9' && fields[2] === client && fields[3] === '01' && fields[7] === uid
  })
}

// Never accept an image, URL or key from the web client. Do not store the still.
const request = get('http://127.0.0.1:3001/camera/upper.jpg', {
  signal: AbortSignal.timeout(12000),

}, (response) => {
  const port = response.socket.localPort
  if (!port || !fromHal(port, process.argv[3] ?? '')) process.exit(1)
  if (response.statusCode !== 200) process.exit(1)
  const chunks: Buffer[] = []
  let size = 0
  response.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size > 4_000_000) process.exit(1)
    chunks.push(chunk)
  })
  response.on('end', () => {
    const key = scan(Buffer.concat(chunks), process.argv[2] ?? '')
    if (!key) process.exit(1)
    process.stdout.write(key)
  })
})
request.on('error', () => process.exit(1))
