# Testing

| Layer | Tool | Where | Run |
|---|---|---|---|
| TS unit | Vitest (node env by default; add `// @vitest-environment jsdom` for components) | `src/<area>/tests/*.test.ts` | `pnpm test` |
| TS contract | Vitest | `src/server/tests/openapi.contract.test.ts`, `src/hardware/tests/contract.fixtures.test.ts` | `pnpm test` |
| Browser | Node smoke now; Playwright `*.e2e.ts` in Phase 4.3 | `tests/browser/` | `pnpm build && pnpm test:browser` |
| Installer | Vitest, sourcing `scripts/install-hal` against a scratch root with stub `systemctl`/`mount`/`swapon` | `tests/scripts/` | `pnpm test` |
| Rust | cargo test (+ llvm-cov in CI) | in-module `#[cfg(test)]` | `pnpm hal:test` |
| Mutation | Stryker, weekly + `mutation-test` label | `stryker.config.mjs` | `pnpm test:mutation` |
| Knowledge | OKF validator | `knowledge/` | `python scripts/validate_knowledge.py` |

Coverage gates live in Codecov (`codecov.yml`), flags `javascript` and `rust`.

## Coverage and mutation passes

Run `pnpm test run --coverage` to inspect uncovered lines and branches in
`coverage/lcov-report/index.html`. CI submits `coverage/lcov.info` and JUnit
results for JavaScript, and `hal/lcov.info` for Rust.

For a quick mutation pass, choose a module and its dedicated suite.

```sh
MUTATION_SCOPE=src/hardware/quality.ts pnpm test:mutation --testFiles src/hardware/tests/quality.test.ts
node scripts/mutation-hitlist.mjs
```

Omit `--testFiles` to include related suites. Use `pnpm test:mutation:incremental`
to reuse earlier results. The HTML and JSON reports are in `reports/mutation/`.

The Mutation Testing workflow runs Saturdays at 06:00 UTC, on the
`mutation-test` PR label, or manually with an optional source glob. Download
`mutation-hitlist` for the summary and `mutation-report-*` for full details.
The [Seedypod mutation skill](https://github.com/seedypod/core/blob/dev/.agents/skills/seedypod-mutation/SKILL.md)
describes how to verify a survivor before and after adding a test.
