import { Button } from '@/src/components/ds/core'
import { trpc } from '@/src/utils/trpc'
import { Section } from './Section'

export function SshSection() {
  const q = trpc.ssh.status.useQuery(undefined, {
    refetchInterval: q => ['pending', 'active'].includes(q.state.data?.state ?? '') ? 10000 : false,
    retry: false,
  })
  const change = trpc.ssh.change.useMutation({ onSettled: () => {
    void q.refetch()
  } })
  const s = q.data
  if (!s || s.state === 'unavailable') return null
  const busy = change.isPending
  return (
    <Section id="ssh" title="Temporary SSH" sub="15 minutes of diagnostic shell access. No sudo. Your existing SSH settings stay unchanged.">
      <div className="flex flex-col items-start gap-3 py-3 text-sm">
        {s.state === 'off' && <Button size="sm" disabled={busy} onClick={() => change.mutate('begin')}>Start pairing</Button>}
        {s.state === 'pending' && (
          <>
            <p>On a trusted computer, run scripts/ssh/pair from the Seedypod source with this code and your Ed25519 public key. Only show a QR code you made yourself.</p>
            <code className="break-all">{s.nonce}</code>
            <p>
              Hold the QR code in front of the upper camera. Scan before
              {' '}
              {new Date(s.until).toLocaleTimeString()}
              . The scan is not saved.
            </p>
            <Button size="sm" disabled={busy} onClick={() => change.mutate('scan')}>{busy ? 'Working…' : 'Scan upper camera'}</Button>
          </>
        )}
        {s.state === 'active' && (
          <>
            <p>
              Access ends at
              {' '}
              {new Date(s.until).toLocaleTimeString()}
              . Verify both fingerprints before connecting.
            </p>
            <code className="break-all">
              ssh -p 2222 seedypod-diag@
              {window.location.hostname}
            </code>
            <p className="break-all">
              Your key ·
              {' '}
              {s.key}
            </p>
            <p className="break-all">
              Host ·
              {' '}
              {s.host}
            </p>
          </>
        )}
        {s.state !== 'off' && <Button size="sm" disabled={busy} onClick={() => change.mutate('stop')}>{s.state === 'pending' ? 'Cancel pairing' : 'End access'}</Button>}
        {change.error && <p role="alert">{change.error.message}</p>}
        {q.isError && <p role="alert">Status unavailable. Refresh to verify access.</p>}
      </div>
    </Section>
  )
}
