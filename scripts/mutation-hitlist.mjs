// Summarize a local Stryker report or a directory downloaded from Actions.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const input = process.argv[2] ?? 'reports/mutation/report.json'
const reports = statSync(input).isDirectory()
  ? readdirSync(input, { recursive: true }).filter(name => name.endsWith('/report.json') || name === 'report.json').sort().map(name => join(input, name))
  : [input]
const expected = JSON.parse(process.env.EXPECTED_SHARDS ?? '[]')
const missing = expected.filter(name => !reports.includes(join(input, `mutation-report-${name}`, 'report.json')))
const incomplete = missing.length > 0 || process.env.MUTATION_RESULT === 'failure'
if (!reports.length && !expected.length) throw new Error(`No Stryker report.json found in ${input}`)

const counts = { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0, CompileError: 0, RuntimeError: 0, Ignored: 0 }
const files = new Set()
const gaps = []
for (const report of reports) {
  const { files: entries } = JSON.parse(readFileSync(report, 'utf8'))
  for (const [file, { mutants }] of Object.entries(entries)) {
    if (files.has(file)) throw new Error(`Overlapping mutation shards for ${file}`)
    files.add(file)
    for (const mutant of mutants) {
      counts[mutant.status] = (counts[mutant.status] ?? 0) + 1
      if (['Survived', 'NoCoverage'].includes(mutant.status)) gaps.push({ file, ...mutant })
    }
  }
}

// Stryker counts timeouts as detected and excludes invalid and ignored mutants.
const detected = counts.Killed + counts.Timeout
const total = detected + gaps.length
const score = total ? `${(100 * detected / total).toFixed(2)}%` : 'n/a'
const lines = [
  incomplete ? '# Mutation testing (incomplete)' : '# Mutation testing',
  ...(incomplete ? ['', 'Only available reports are included. Check the shard jobs for failures.'] : []),
  ...(missing.length ? [`Missing reports for ${missing.join(', ')}.`] : []),
  '',
  `**${score}** detected (${detected}/${total}) across ${files.size} files`,
  '',
  ...Object.entries(counts).map(([status, n]) => `- ${status} ${n}`),
  '',
  '## Survivors and uncovered mutations',
  '',
]
gaps.sort((a, b) => b.status.localeCompare(a.status) || a.file.localeCompare(b.file) || a.location.start.line - b.location.start.line)
for (const { file, status, location, mutatorName, replacement } of gaps.slice(0, 50)) {
  const change = JSON.stringify(replacement ?? '').replaceAll('`', 'ˋ').slice(0, 120)
  lines.push(`- ${status} at \`${file}:${location.start.line}:${location.start.column}\` · ${mutatorName} → \`${change}\``)
}
if (!reports.length) lines.push('No reports available.')
else if (!gaps.length) lines.push('No survivors or uncovered mutations in the available reports.')
if (gaps.length > 50) lines.push(`\nSee the shard reports for the remaining ${gaps.length - 50} mutations.`)
const markdown = lines.join('\n') + '\n'
mkdirSync('reports/mutation', { recursive: true })
writeFileSync('reports/mutation/hitlist.md', markdown)
process.stdout.write(markdown)
