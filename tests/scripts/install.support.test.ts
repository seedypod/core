/**
 * scripts/install's support commands, against a scratch root with a stub sudo:
 * seedypod-info and seedypod-logs land in /usr/local/bin, runnable by any login.
 */
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const scripts = resolve(import.meta.dirname, '../../scripts')

let dir: string
let root: string
let prefix: string
let bin: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'install-support-'))
  root = join(dir, 'root')
  prefix = join(dir, 'opt/seedypod')
  bin = join(dir, 'bin')
  for (const d of [root, join(prefix, 'scripts'), bin]) mkdirSync(d, { recursive: true })
  for (const n of ['seedypod-info', 'seedypod-logs']) copyFileSync(join(scripts, n), join(prefix, 'scripts', n))
  // Ownership needs root; everything else runs as it would.
  writeFileSync(join(bin, 'sudo'), '#!/bin/sh\nif [ "$1" = install ]; then shift; args=; while [ "$#" -gt 0 ]; do case "$1" in -o|-g) shift 2 ;; *) args="$args $1"; shift ;; esac; done; exec install $args; fi\nexec "$@"\n')
  writeFileSync(join(bin, 'journalctl'), '#!/bin/sh\nexit 0\n')
  for (const n of ['sudo', 'journalctl']) chmodSync(join(bin, n), 0o755)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function install() {
  return spawnSync('bash', ['-c', `source "${join(scripts, 'install')}"; install_support_commands`], {
    encoding: 'utf8',
    env: { PATH: `${bin}:${process.env.PATH}`, SEEDYPOD_ROOT: root, SEEDYPOD_PREFIX: prefix, SEEDYPOD_LIB_ONLY: '1' },
  })
}

describe('install_support_commands', () => {
  it('puts both commands on the PATH, executable, as the release has them', () => {
    expect(install().status).toBe(0)
    for (const n of ['seedypod-info', 'seedypod-logs']) {
      const installed = join(root, 'usr/local/bin', n)
      expect(readFileSync(installed, 'utf8')).toBe(readFileSync(join(scripts, n), 'utf8'))
      expect(statSync(installed).mode & 0o777).toBe(0o755)
    }
  })

  it('installs seedypod-logs where it finds seedypod-info: beside it', () => {
    install()
    const r = spawnSync(join(root, 'usr/local/bin/seedypod-logs'), ['--since', 'today'], {
      encoding: 'utf8',
      env: { PATH: `${bin}:${process.env.PATH}`, SEEDYPOD_INFO_ROOT: join(dir, 'empty'), SEEDYPOD_API: '127.0.0.1:1', SEEDYPOD_HAL_API: '127.0.0.1:1' },
    })
    expect(r.stdout).toContain('=== versions ===')
  })

  it('fails, for the installer to warn about, when a command is missing from the prefix', () => {
    rmSync(join(prefix, 'scripts/seedypod-logs'))
    expect(install().status).not.toBe(0)
  })
})
