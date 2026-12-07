/**
 * seedypod-info and seedypod-logs, the bug-report commands: against a fake core
 * (an HTTP server here), a fake /proc, /sys, /dev, /etc and /var, and stub
 * lsusb, systemctl, journalctl and friends on the PATH.
 */
import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.setConfig({ testTimeout: 20_000 })

const repo = resolve(import.meta.dirname, '../..')
const INFO = join(repo, 'scripts/seedypod-info')
const LOGS = join(repo, 'scripts/seedypod-logs')

const SYSTEM = {
  coreVersion: 'dev@081abf0',
  coreHost: { hostname: 'seedypod', arch: 'arm' },
  halOnline: true,
  system: { contract: 1, unitId: 'gardyn-db753a85', model: 'gardyn 3.0', halVersion: '0.1.0' },
}
const HAL_TOML = `[mqtt]
url = "mqtt://seedypod:broker-pass-9@127.0.0.1:1883"
password = "hunter2hunter2"

[usb_recovery]
# reboot_attempts = 9
reboot_attempts = 3   # proved on this unit
core_addr = "192.168.4.20:3000"

[button]
attempts = 7
`
const JOURNAL = [
  'Dec 06 12:50:45 Gardyn hald[315]: 2026-12-06T17:50:45.343297Z  WARN hald::usb: USB bus is empty after boot controller=20980000.usb',
  'Dec 06 12:50:46 Gardyn node[411]: wifi: joined ssid="Attic Net 5G" as 192.168.4.31 (b8:27:eb:12:34:56), gateway fe80::1a2b:3cff:fe4d:5e6f',
  'Dec 06 12:50:47 Gardyn node[411]: notify: POST https://ntfy.example/t failed, apiKey=tk_live_4f9a81 token: "abc def"',
  'Dec 06 12:50:48 Gardyn node[411]: wifi: still on HomeSweetHome',
].join('\n')

let dir: string
let root: string
let bin: string
let server: Server
let api: string
/** What the fake core and hald answer; a missing path is a 404. */
let answers: Record<string, unknown>

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'seedypod-logs-'))
  root = join(dir, 'root')
  bin = join(dir, 'bin')
  for (const d of [root, bin, join(dir, 'out')]) mkdirSync(d)
  // Only what the scripts can't do without; curl too, for the fake core.
  for (const tool of ['bash', 'sed', 'awk', 'tr', 'tail', 'grep', 'date', 'dirname', 'uname', 'ls', 'cat', 'env', 'curl']) {
    const at = ['/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin'].map(d => join(d, tool)).find(existsSync)
    if (at) symlinkSync(at, join(bin, tool))
  }
  answers = { '/api/system': SYSTEM, '/health': { ok: true } }
  server = createServer((req, res) => {
    const body = answers[req.url ?? '']
    res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? {}))
  })
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok))
  api = `127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise(ok => server.close(ok))
  rmSync(dir, { recursive: true, force: true })
})

function files(f: Record<string, string>) {
  for (const [path, text] of Object.entries(f)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
function stub(name: string, body: string) {
  // Never through a link to the real tool.
  rmSync(join(bin, name), { force: true })
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
  chmodSync(join(bin, name), 0o755)
}
/** A Gardyn 3.0 on a Pi Zero W whose hub came up, with the tools a unit has. */
function unit() {
  files({
    'proc/device-tree/model': 'Raspberry Pi Zero W Rev 1.1\0',
    'proc/uptime': '93784.55 90000.00\n',
    'etc/os-release': 'NAME="Raspbian GNU/Linux"\nPRETTY_NAME="Raspbian GNU/Linux 13 (trixie)"\n',
    'sys/devices/platform/soc/soc:firmware/get_throttled': '50000\n',
    'sys/class/thermal/thermal_zone0/temp': '49768\n',
    'sys/bus/platform/devices/20980000.usb/hprt0': 'HPRT0 = 0x00001405\n',
    'sys/bus/platform/devices/20980000.serial/unrelated': '',
    'sys/bus/usb/devices/usb1/power/control': 'auto\n',
    'sys/bus/usb/devices/usb1/power/runtime_status': 'active\n',
    'sys/bus/usb/devices/usb1/idVendor': '1d6b\n',
    'sys/bus/usb/devices/usb1/idProduct': '0002\n',
    'sys/bus/usb/devices/usb1/product': 'DWC OTG Controller\n',
    'sys/bus/usb/devices/1-1.2/power/control': 'on\n',
    'sys/bus/usb/devices/1-1.2/power/runtime_status': 'suspended\n',
    'sys/bus/usb/devices/1-1:1.0/bInterfaceClass': '09\n',
    'dev/seedypod/camera-upper': '',
    'dev/video0': '',
    'dev/video10': '',
    'etc/udev/rules.d/70-seedypod-cameras.rules': '# cameras\n',
    'etc/seedypod/hal.toml': HAL_TOML,
    'etc/seedypod/unit.env': 'HAL_MQTT_URL=mqtt://seedypod:env-pass-1@127.0.0.1\n',
    'usr/local/share/seedypod/version': 'dev@abc1234\n',
    'var/lib/seedypod/boot-log': Array.from({ length: 25 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00Z clock=synced up=92 boot=b${i} hub=1 hprt0=0x00001405 outcome=up`).join('\n') + '\n',
  })
  stub('hald', 'echo "hald 0.1.0 (d544909)"')
  stub('lsusb', 'if [ "$1" = -t ]; then echo "/:  Bus 001.Port 001: Dev 001, Class=root_hub, Driver=dwc_otg/1p, 480M"; else echo "Bus 001 Device 001: ID 1d6b:0002 Linux Foundation 2.0 root hub"; fi')
  stub('systemctl', 'case "$1:$2" in is-active:seedypod-usb-recover.service) echo failed; exit 3 ;; is-active:*) echo active ;; is-enabled:mosquitto.service) echo disabled; exit 1 ;; is-enabled:*) echo enabled ;; esac')
  stub('iwgetid', 'echo HomeSweetHome')
  stub('nmcli', 'echo "yes:Attic Net 5G"; echo "no:Neighbour\\:2.4"; echo "no:ab"')
}
/** journalctl that records how it was called, one call a line, and prints JOURNAL. */
function journal(extra = '') {
  writeFileSync(join(dir, 'journal.txt'), `${JOURNAL}\n`)
  stub('journalctl', `echo "$*" >> "${join(dir, 'journalctl.log')}"\n${extra}\ncase " $* " in *" --lines=0 "*) exit 0 ;; esac\ncat "${join(dir, 'journal.txt')}"`)
}
const calls = () => (existsSync(join(dir, 'journalctl.log')) ? readFileSync(join(dir, 'journalctl.log'), 'utf8').trim().split('\n') : [])

function run(script: string, args: string[] = [], input?: string): Promise<{ code: number, out: string, err: string }> {
  return new Promise((ok) => {
    const child = execFile(script, args, {
      encoding: 'utf8',
      env: { PATH: bin, SEEDYPOD_INFO_ROOT: root, SEEDYPOD_API: api, SEEDYPOD_HAL_API: api, SEEDYPOD_LOGS_DIR: join(dir, 'out'), HOME: dir },
    }, (error, out, err) => ok({ code: error ? Number(error.code ?? 1) : 0, out, err }))
    child.stdin?.end(input ?? '')
  })
}
const redact = async (text: string) => (await run(INFO, ['--redact'], `${text}\n`)).out.trimEnd()

describe('seedypod-info', () => {
  it('names the versions, the board, the USB bus and the services', async () => {
    unit()
    const { code, out } = await run(INFO)
    expect(code).toBe(0)
    expect(out).toMatch(/^core: +dev@081abf0$/m)
    expect(out).toMatch(/^hald: +0\.1\.0 \(d544909\)$/m)
    expect(out).toMatch(/^hald link: +core hears hald$/m)
    expect(out).toMatch(/^hald http: +answering$/m)
    expect(out).toMatch(/^model: +gardyn 3\.0$/m)
    expect(out).toMatch(/^board: +Raspberry Pi Zero W Rev 1\.1$/m)
    expect(out).toMatch(/^os: +Raspbian GNU\/Linux 13 \(trixie\)$/m)
    expect(out).toMatch(/^kernel: +\S+ \S+/m)
    expect(out).toMatch(/^uptime: +1d 2h 3m \(93784 s\)$/m)
    expect(out).toMatch(/^throttled: +0x50000$/m)
    expect(out).toMatch(/^temperature: +49\.7 C$/m)
    expect(out).toContain('  Bus 001 Device 001: ID 1d6b:0002 Linux Foundation 2.0 root hub')
    expect(out).toContain('  /:  Bus 001.Port 001: Dev 001, Class=root_hub, Driver=dwc_otg/1p, 480M')
    expect(out).toMatch(/^controller: +20980000\.usb$/m)
    expect(out).toMatch(/^hprt0: +HPRT0 = 0x00001405$/m)
    expect(out).toMatch(/^ {2}usb1 +1d6b:0002 +auto \/ active {2}DWC OTG Controller$/m)
    expect(out).toMatch(/^ {2}1-1\.2 +- +on \/ suspended/m)
    // An interface has no power/control of its own to report.
    expect(out).not.toContain('1-1:1.0')
    expect(out).toContain('camera-upper')
    expect(out).toMatch(/^video nodes: +video0 video10$/m)
    expect(out).toMatch(/^camera rules: +present$/m)
    expect(out).toMatch(/^ {2}seedypod-core +active \(enabled\)$/m)
    expect(out).toMatch(/^ {2}seedypod-usb-recover +failed \(enabled\)$/m)
    expect(out).toMatch(/^ {2}mosquitto +active \(disabled\)$/m)
  })

  it('shows the last 20 boots on record', async () => {
    unit()
    const { out } = await run(INFO)
    const boots = out.split('\n').filter(l => l.includes('clock=synced'))
    expect(boots).toHaveLength(20)
    expect(boots[0]).toContain('boot=b5 ')
    expect(boots[19]).toContain('boot=b24 ')
  })

  it('shows [usb_recovery] as hald runs it: its defaults, and what hal.toml sets over them', async () => {
    unit()
    const { out } = await run(INFO)
    const section = out.slice(out.indexOf('=== usb_recovery ==='), out.indexOf('=== services ==='))
    expect(section).toContain('  reboot_attempts = 3  (hal.toml)')
    // Another table's key of the same name, and a commented line, set nothing here.
    expect(section).toContain('  attempts = 2\n')
    expect(section).toContain('  boot_wait_s = 90\n')
    expect(section).toContain('  core_addr = "<ip>:3000"  (hal.toml)')
  })

  it('has the same [usb_recovery] defaults as hald', () => {
    const rust = readFileSync(join(repo, 'hal/crates/hald/src/config.rs'), 'utf8')
    const body = /impl Default for UsbRecovery \{[\s\S]*?Self \{([\s\S]*?)\n {8}\}/.exec(rust)?.[1] ?? ''
    const hald = [...body.matchAll(/(\w+): ([^,\n]+),/g)].map(m => `${m[1]}=${m[2].replace('.into()', '')}`)
    expect(hald.length).toBeGreaterThan(5)
    const script = readFileSync(INFO, 'utf8')
    const list = /for pair in ([\s\S]*?); do/.exec(script)?.[1] ?? ''
    const ours = list.replace(/\\\n/g, ' ').split(/\s+/).filter(Boolean).map(p => p.replace(/^'|'$/g, ''))
    expect(ours).toEqual(hald)
  })

  it('never prints hal.toml or unit.env beyond the [usb_recovery] keys', async () => {
    unit()
    const { out } = await run(INFO)
    for (const secret of ['broker-pass-9', 'hunter2hunter2', 'env-pass-1', '[mqtt]', 'HAL_MQTT_URL', '192.168.4.20', 'gardyn-db753a85']) expect(out).not.toContain(secret)
  })

  it('says unknown or - for everything on a machine with none of it, and still exits 0', async () => {
    answers = {}
    const { code, out, err } = await run(INFO)
    expect(code).toBe(0)
    expect(err).toBe('')
    expect(out).toMatch(/^core: +unknown \(core isn't answering\)$/m)
    for (const label of ['hald', 'hald link', 'model', 'board', 'os', 'uptime', 'throttled', 'temperature', 'controller', 'hprt0']) expect(out).toMatch(new RegExp(`^${label}: +unknown$`, 'm'))
    expect(out).toMatch(/^hald http: +not answering$/m)
    expect(out).toContain('  - (lsusb isn\'t installed)')
    expect(out).toContain('  - (no USB devices in /sys)')
    expect(out).toContain('  - (no /dev/seedypod)')
    expect(out).toMatch(/^video nodes: +-$/m)
    expect(out).toMatch(/^camera rules: +absent/m)
    expect(out).toContain('(hal.toml isn\'t readable: hald\'s defaults)')
    expect(out).toContain('  reboot_attempts = 0\n')
    expect(out).toMatch(/^ {2}hald +unknown \(unknown\)$/m)
    expect(out).toMatch(/- \(no .*boot-log\)/)
    // Every section is still there.
    expect(out.match(/^=== .* ===$/gm)).toHaveLength(7)
  })

  it('falls back to the installed version when core is down, and says so', async () => {
    unit()
    answers = {}
    const { out } = await run(INFO)
    expect(out).toMatch(/^core: +dev@abc1234 \(as installed; core isn't answering\)$/m)
    expect(out).toMatch(/^hald link: +unknown$/m)
  })

  it('says when core has lost hald, or there are two controllers to choose from', async () => {
    unit()
    answers = { '/api/system': { ...SYSTEM, halOnline: false, system: null } }
    files({ 'sys/bus/platform/devices/3f980000.usb/hprt0': 'HPRT0 = 0x0\n' })
    const { out } = await run(INFO)
    expect(out).toMatch(/^hald link: +core doesn't hear hald$/m)
    expect(out).toMatch(/^model: +unknown$/m)
    expect(out).toMatch(/^controller: +unknown$/m)
  })

  it('reads the throttled flags from vcgencmd where sysfs has none', async () => {
    unit()
    rmSync(join(root, 'sys/devices/platform/soc/soc:firmware/get_throttled'))
    stub('vcgencmd', '[ "$1" = get_throttled ] && echo throttled=0x0')
    expect((await run(INFO)).out).toMatch(/^throttled: +0x0$/m)
  })

  it('refuses an argument it doesn\'t know', async () => {
    expect(await run(INFO, ['--everything'])).toMatchObject({ code: 2, out: '', err: 'Unknown argument: --everything\n' })
    expect((await run(INFO, ['--help'])).out).toContain('Usage: seedypod-info')
  })
})

describe('redaction', () => {
  it('replaces IP addresses, and keeps this machine\'s own', async () => {
    expect(await redact('wlan0 192.168.4.31/24 gw 192.168.4.1, dns 10.0.0.2,10.0.0.3')).toBe('wlan0 <ip>/24 gw <ip>, dns <ip>,<ip>')
    expect(await redact('listening on http://127.0.0.1:3000 and 0.0.0.0:3000')).toBe('listening on http://127.0.0.1:3000 and 0.0.0.0:3000')
    expect(await redact('fe80::ba27:ebff:fe12:3456%wlan0 2001:db8:1:2:3:4:5:6 2001:db8::')).toBe('<ip>%wlan0 <ip> <ip>')
    expect(await redact('http://user@192.168.4.9/')).toBe('http://<redacted>@<ip>/')
  })

  it('replaces MAC addresses', async () => {
    expect(await redact('wlan0: b8:27:eb:12:34:56 B8-27-EB-12-34-56')).toBe('wlan0: <mac> <mac>')
  })

  it('replaces keys, tokens and passwords, however they\'re written', async () => {
    expect(await redact('api_key=abc123 next')).toBe('api_key=<redacted> next')
    expect(await redact('{"apiKey":"s3cr3t","port":3000}')).toBe('{"apiKey":<redacted>,"port":3000}')
    expect(await redact('PASSWORD: "hunter two" ok')).toBe('PASSWORD: <redacted> ok')
    expect(await redact('psk=\'correct horse\'; token = tk_1')).toBe('psk=<redacted>; token = <redacted>')
    expect(await redact('Authorization: Bearer abc.def-123')).not.toContain('abc.def-123')
    expect(await redact('mqtt://seedypod:broker-pass@localhost:1883')).toBe('mqtt://<redacted>@localhost:1883')
  })

  it('replaces Wi-Fi names: where a line labels one, and the ones this machine knows', async () => {
    expect(await redact('joined ssid="My Home Net" ok; SSID: Cafe5G, essid=foo')).toBe('joined ssid=<wifi> ok; SSID: <wifi>, essid=<wifi>')
    unit()
    expect(await redact('still on HomeSweetHome; saw "Attic Net 5G" and Neighbour:2.4')).toBe('still on <wifi>; saw "<wifi>" and <wifi>')
    // A two-letter name would be replaced inside every other word.
    expect(await redact('absolutely fabulous')).toBe('absolutely fabulous')
  })

  it('leaves the lines a USB report is read for as they are', async () => {
    const lines = [
      'Dec 06 12:50:45 Gardyn hald[315]: 2026-12-06T17:50:45.343297Z  WARN hald::usb: USB bus is empty after boot controller=20980000.usb',
      'Bus 001 Device 004: ID 0c45:6366 Microdia Webcam, Linux 6.12.47+rpt-rpi-v6',
      '[  133.710190] hprt0_show(1c369680) -> platform_dev 53a370f6, otg_dev a0d3b4ab',
      '2026-12-06T17:51:27Z clock=stale up=132 boot=c0488fb1 core_s=58 hub=0 hprt0=0x00001c00 cameras=0 temp=39.0 outcome=gave-up',
      '[   91.007550] usb 1-1.2: can\'t set config #1, error -22',
      'hal_core::safety: pump refused fault=dry-run; cameras::discover found 2',
    ]
    for (const line of lines) expect(await redact(line)).toBe(line)
  })
})

describe('seedypod-logs', () => {
  it('prints seedypod-info, then follows core\'s journal', async () => {
    unit()
    journal()
    const { code, out } = await run(LOGS)
    expect(code).toBe(0)
    expect(out.indexOf('=== versions ===')).toBeGreaterThan(-1)
    expect(out.indexOf('USB bus is empty')).toBeGreaterThan(out.indexOf('=== boot-log'))
    expect(calls()).toEqual(['-u seedypod-core.service -f --no-pager'])
  })

  it('adds hald and its USB recovery to the timeline with --hal', async () => {
    journal()
    await run(LOGS, ['--hal'])
    expect(calls()).toEqual(['-u seedypod-core.service -u hald.service -u seedypod-usb-recover.service -f --no-pager'])
  })

  it('prints a time window and stops, rather than following', async () => {
    journal()
    await run(LOGS, ['--since', '10 min ago', '--hal', '--until', 'now', '--no-pager'])
    expect(calls()).toEqual([
      '--since 10 min ago --until now --lines=0 --no-pager',
      '-u seedypod-core.service -u hald.service -u seedypod-usb-recover.service --since 10 min ago --until now --no-pager',
    ])
  })

  it('redacts the journal', async () => {
    unit()
    journal()
    const { out } = await run(LOGS, ['--since', 'today'])
    for (const secret of ['Attic Net 5G', 'HomeSweetHome', '192.168.4.31', 'b8:27:eb:12:34:56', 'fe80::1a2b', 'tk_live_4f9a81', 'abc def']) expect(out).not.toContain(secret)
    expect(out).toContain('wifi: joined ssid=<wifi> as <ip> (<mac>), gateway <ip>')
    expect(out).toContain('apiKey=<redacted> token: <redacted>')
  })

  it('refuses a flag with no value, an unknown argument, and a window journalctl can\'t read', async () => {
    journal('case " $* " in *" --since never "*) echo "Failed to parse timestamp: never" >&2; exit 1 ;; esac')
    expect(await run(LOGS, ['--since'])).toMatchObject({ code: 2, out: '', err: 'Missing value for --since\n' })
    expect(await run(LOGS, ['--until', '--hal'])).toMatchObject({ code: 2, out: '', err: 'Missing value for --until\n' })
    expect(await run(LOGS, ['--since', ''])).toMatchObject({ code: 2, out: '' })
    const unknown = await run(LOGS, ['--firmware'])
    expect(unknown).toMatchObject({ code: 2, out: '' })
    expect(unknown.err).toContain('Unknown argument: --firmware\nUsage: seedypod-logs')
    const bad = await run(LOGS, ['--bundle', '--since', 'never'])
    expect(bad).toMatchObject({ code: 2, out: '' })
    expect(bad.err).toContain('Cannot read the journal for that time window.')
    expect(readdirSync(join(dir, 'out'))).toEqual([])
    expect((await run(LOGS, ['-h'])).out).toBe('Usage: seedypod-logs [--hal] [--since TIME] [--until TIME] [--bundle]\n')
  })

  it('still prints seedypod-info on a machine with no journalctl', async () => {
    const { code, out } = await run(LOGS, ['--since', 'today'])
    expect(code).toBe(0)
    expect(out).toContain('=== versions ===')
    expect(out).toContain('- (journalctl isn\'t installed)')
  })
})

describe('seedypod-logs --bundle', () => {
  const bundle = async (args: string[] = []) => {
    const r = await run(LOGS, ['--bundle', ...args])
    const path = r.out.trim()
    return { ...r, path, text: existsSync(path) ? readFileSync(path, 'utf8') : '' }
  }

  it('writes one text file and prints its path, alone, for scp', async () => {
    unit()
    journal()
    stub('dmesg', 'echo "[    5.295187] usbcore: registered new interface driver usbhid"; echo "[    6.000000] brcmfmac: wlan0 up 192.168.4.31"; echo "[   91.007550] usb usb1: can\'t set config #1, error -22"; echo "[   92.000000] random: crng init done"')
    const { code, path, err, text } = await bundle()
    expect(code).toBe(0)
    expect(path).toMatch(new RegExp(`^${join(dir, 'out')}/seedypod-logs-\\d{8}-\\d{6}\\.txt$`))
    expect(err).toContain('Attach that file to your issue')
    expect(text).toMatch(/^seedypod-logs --bundle, \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n/)
    expect(text).toMatch(/^core: +dev@081abf0$/m)
    for (const u of ['seedypod-core', 'hald', 'seedypod-usb-recover']) expect(text).toContain(`=== journal: ${u} (this boot, last 1000 lines) ===`)
    expect(calls()).toEqual(['seedypod-core', 'hald', 'seedypod-usb-recover'].map(u => `-u ${u}.service -b -n 1000 --no-pager`))
    const kernel = text.slice(text.indexOf('=== kernel: USB lines'))
    expect(kernel).toContain('usbcore: registered new interface driver usbhid')
    expect(kernel).toContain('usb usb1: can\'t set config #1, error -22')
    expect(kernel).not.toContain('crng')
    expect(kernel).not.toContain('brcmfmac')
  })

  it('has no Wi-Fi name, address, key or config file contents in it', async () => {
    unit()
    journal()
    const { text } = await bundle()
    expect(text).toContain('USB bus is empty after boot')
    for (const secret of ['Attic Net 5G', 'HomeSweetHome', '192.168.4.', 'b8:27:eb:12:34:56', 'fe80::1a2b', 'tk_live_4f9a81', 'abc def', 'broker-pass-9', 'hunter2hunter2', 'env-pass-1']) expect(text).not.toContain(secret)
  })

  it('takes a time window in place of this boot\'s last lines', async () => {
    journal()
    const { text } = await bundle(['--since', '12:00', '--until', '13:00'])
    expect(text).toContain('=== journal: hald (--since 12:00 --until 13:00) ===')
    expect(calls().slice(1, 4)).toEqual(['seedypod-core', 'hald', 'seedypod-usb-recover'].map(u => `-u ${u}.service --since 12:00 --until 13:00 --no-pager`))
  })

  it('takes the kernel\'s lines from the journal where dmesg is root\'s, and says so when neither reads', async () => {
    journal('case " $* " in *" -k "*) echo "Dec 06 12:49:01 Gardyn kernel: dwc_otg: version 3.00a"; exit 0 ;; esac')
    stub('dmesg', 'echo "dmesg: read kernel buffer failed: Operation not permitted" >&2; exit 1')
    expect((await bundle()).text).toMatch(/=== kernel: USB lines \(last 300\) ===\nDec 06 12:49:01 Gardyn kernel: dwc_otg: version 3\.00a\n$/)
    rmSync(join(bin, 'journalctl'))
    rmSync(join(dir, 'out'), { recursive: true })
    mkdirSync(join(dir, 'out'))
    const { code, text } = await bundle()
    expect(code).toBe(0)
    expect(text).toContain('- (the kernel log isn\'t readable from this login; add: sudo dmesg | grep -i usb)')
    expect(text).toContain('- (journalctl isn\'t installed)')
  })

  it('fails without writing through a file that\'s already there, or into a directory that isn\'t', async () => {
    journal()
    stub('date', 'case "$1" in +%Y%m%d-%H%M%S) echo 20261206-125000 ;; *) echo 2026-12-06T17:50:00Z ;; esac')
    const taken = join(dir, 'out/seedypod-logs-20261206-125000.txt')
    writeFileSync(taken, 'someone else\'s')
    expect(await run(LOGS, ['--bundle'])).toMatchObject({ code: 1, out: '', err: `Cannot write ${taken}\n` })
    expect(readFileSync(taken, 'utf8')).toBe('someone else\'s')
  })
})
