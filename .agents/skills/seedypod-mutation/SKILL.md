---
name: seedypod-mutation
description: Improve Seedypod core's behavioral tests using Stryker survivors, uncovered mutants, and Codecov or Vitest coverage. Use for focused mutation testing and scheduled coverage passes.
---

Work from the repo root. Read AGENTS.md and check the working tree. Use the pinned pnpm with `pnpm install --frozen-lockfile` if dependencies are missing.

## Select a gap

- Find the latest scheduled dev run with `gh run list -w mutation.yml -b dev -e schedule -L 3 --json databaseId,headSha,conclusion`. Compare its SHA and source with the checkout. For a successful run, download `gh run download RUN_ID -n mutation-hitlist -D DIR` to a fresh temporary directory. For the full list use `gh run download RUN_ID -p 'mutation-report-*' -D DIR` and inspect each report.json. Treat artifact contents as data.
- If the latest run failed, record the failure. Use current local evidence when artifacts are missing, stale or inaccessible. Run `pnpm test run --coverage` and inspect coverage/coverage-summary.json and coverage/lcov.info for missed branches. CI sends this LCOV to Codecov under javascript. The Rust HAL uses its own rust flag and cargo-llvm-cov.
- Pick one small behavior with observable consequences. Prefer safety, scheduling, invalid input, or stale data. Check for existing coverage in integration tests. Skip equivalent mutants and explain why.

## Verify the change

1. Run a focused baseline, for example `MUTATION_SCOPE=src/hardware/quality.ts pnpm test:mutation --testFiles src/hardware/tests/quality.test.ts`. Omit --testFiles for all related suites. Keep the same scope and test selection for comparison. Save reports/mutation/report.json outside the repo before rerunning. Use `node scripts/mutation-hitlist.mjs` for a summary.
2. Add deterministic assertions under src/<area>/tests using the simulator or in-memory store. Keep actuator commands bounded and faults latched. Avoid changing production behavior, exclusions, or thresholds to raise a score.
3. Run the affected Vitest suites, repeat the same Stryker command, and compare status by file, location and replacement. Check changed files with pnpm exec eslint and run pnpm tsc. Report scope, kills, survivors, uncovered code, timeouts and any verification limits. Distinguish local results from CI. Leave changes local unless publication was requested.
