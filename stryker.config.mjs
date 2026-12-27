// @ts-check
// CI selects one area at a time. Manual scopes keep the same exclusions.
export const areas = ['server', 'mcp', 'hardware', 'lib', 'scheduler', 'grow', 'control', 'notify', 'autopilot']
const scope = process.env.MUTATION_SCOPE || areas.map(area => `src/${area}/**/*.ts`).join(',')

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  packageManager: 'pnpm',
  plugins: ['@stryker-mutator/vitest-runner', '@stryker-mutator/typescript-checker'],
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.config.mts' },
  checkers: ['typescript'],
  tsconfigFile: 'tsconfig.json',
  coverageAnalysis: 'perTest',
  ignorePatterns: ['/coverage', '/test-results', '/hal/target', '/web/dist', '/server/dist', '/data'],
  ignoreStatic: true,
  concurrency: 4,
  timeoutMS: 15000,
  mutate: [
    ...scope.split(','),
    '!src/**/tests/**',
    '!src/**/*.test.ts',
    '!src/**/*.d.ts',
  ],
  reporters: ['html', 'clear-text', 'progress', 'json'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  jsonReporter: { fileName: 'reports/mutation/report.json' },
  incrementalFile: 'reports/mutation/incremental.json',
  tempDirName: '.stryker-tmp',
  cleanTempDir: true,
  thresholds: { high: 80, low: 60, break: null },
}
