import { scan } from './scan'

// Never accept an image, URL or key from the web client. Do not store the still.
async function main() {
  const r = await fetch('http://127.0.0.1:3001/camera/upper.jpg', { redirect: 'error', signal: AbortSignal.timeout(12000) })
  if (!r.ok || !r.body) throw new Error()
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = r.body.getReader()
  for (;;) {
    const { done, value: chunk } = await reader.read()
    if (done) break
    size += chunk.length
    if (size > 4_000_000) throw new Error()
    chunks.push(chunk)
  }
  const key = scan(Buffer.concat(chunks), process.argv[2] ?? '')
  if (!key) throw new Error()
  process.stdout.write(key)
}
void main().catch(() => {
  process.exitCode = 1
})
