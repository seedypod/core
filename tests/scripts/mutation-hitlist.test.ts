import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

it('aggregates shard reports once, separating timeouts, uncovered mutants and invalid mutants', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'seedypod-mutation-'))
  try {
    const shard = (area: string, statuses: string[]) => {
      const dir = join(cwd, 'shards', area)
      mkdirSync(dir, { recursive: true })
      const mutants = statuses.map(status => ({ status, location: { start: { line: 8, column: 3 } }, mutatorName: 'EqualityOperator', replacement: 'x < y' }))
      writeFileSync(join(dir, 'report.json'), JSON.stringify({ files: { [`src/${area}/example.ts`]: { mutants } } }))
      writeFileSync(join(dir, 'incremental.json'), '{}')
    }
    shard('scheduler', ['Killed', 'Timeout', 'Ignored', 'Survived'])
    shard('hardware', ['NoCoverage', 'CompileError', 'RuntimeError'])
    const md = execFileSync(process.execPath, [resolve('scripts/mutation-hitlist.mjs'), 'shards'], { cwd, encoding: 'utf8' })
    expect(md).toContain('50.00%')
    expect(md).toContain('src/hardware/example.ts:8:3')
    expect(md).toContain('src/scheduler/example.ts:8:3')
    expect(readFileSync(join(cwd, 'reports/mutation/hitlist.md'), 'utf8')).toBe(md)
  }
  finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it('flags missing shards and failed jobs while preserving available custom results', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'seedypod-partial-'))
  try {
    const dir = join(cwd, 'shards', 'mutation-report-custom')
    mkdirSync(dir, { recursive: true })
    const summarize = (expected: string[], result = 'success') => execFileSync(process.execPath, [resolve('scripts/mutation-hitlist.mjs'), 'shards'], {
      cwd, encoding: 'utf8', env: { ...process.env, EXPECTED_SHARDS: JSON.stringify(expected), MUTATION_RESULT: result },
    })
    expect(summarize(['custom'], 'failure')).toContain('No reports available')
    writeFileSync(join(dir, 'report.json'), JSON.stringify({ files: { 'src/example.ts': { mutants: [{ status: 'Killed' }] } } }))
    expect(summarize(['custom'])).not.toContain('incomplete')
    expect(summarize(['custom'], 'failure')).toContain('incomplete')
    const partial = summarize(['custom', 'scheduler'])
    expect(partial).toContain('incomplete')
    expect(partial).toContain('Missing reports for scheduler.')
    expect(partial).toContain('1/1')
  }
  finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
