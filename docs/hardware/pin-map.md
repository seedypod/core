---
type: "Reference"
title: "Gardyn hardware map"
description: "Pins, I²C addresses, parts and model detection as documented upstream, with the Phase 1 verification checklist."
status: "stable"
generated: {"by": "claude/fable-5.1", "at": "2026-10-31T04:40:00+00:00"}
sources: [{"resource": "https://github.com/iot-root/garden-of-eden", "title": "iot-root/garden-of-eden (reference implementation, GPL-3; no code copied)"}, {"resource": "stock microSD of a Gardyn Home 3.0 (firmware master.440)", "title": "Stock Gardyn firmware, read-only inspection 2026-11-01 (proprietary; facts only, no code copied)"}, {"resource": "photos of a Gardyn Home 3.0 controller board and pump, 2026-11-01", "title": "Part labels and silkscreen, photographed by the maintainer"}]
---

# Gardyn hardware map

**Status: seedypod is validated on a Gardyn Home 3.0 and a Home 4.0
(2026-12-31).** The readings and dates on this page are from the 3.0, in use since
2026-11-06: its grow light, pump, water level, I²C sensors, over-temp line and both
cameras work. A press of the button switches the light. Its camera hub still
[misses some boots](#known-issue-usb-hub-missing-at-boot). Owners run the 4.0; how it
differs is under [Model detection](#model-detection).
Rows marked "upstream" come from
[iot-root/garden-of-eden](https://github.com/iot-root/garden-of-eden)
(`config.py`, `app/lib/hardware.py`, README). Rows marked "stock fw" match the
firmware on a Gardyn Home 3.0's stock card (hardware profile `hw_gh30`,
version `master.440`, Raspbian 9 on a Pi Zero W), read on 2026-11-01. When a
row is probed on the board, mark it "verified <date>, model X".

BCM numbering (not header pin numbers).

| Function | Interface | Pin / address | Notes | Source |
|---|---|---|---|---|
| Grow light | PWM out | GPIO18 | 20 kHz hardware PWM (stock); upstream used 8 kHz. Verified 2026-11-06, Gardyn 3.0: duty matches at 100 % and 30 % | stock fw + unit |
| Pump | GPIO out | GPIO24 | Stock drives it plain on/off (100 %), 5 min runs, ~10.6 W. seedypod does the same by default (`pump_max_duty = 100`: the pin held high, no PWM) and uses 50 Hz software PWM only below 100 %. Verified 2026-11-16, Gardyn 3.0: 0.93 A at 12.5 V in water at 100 %, with no brown-out. Upstream capped it at 30 % for brown-outs; a brown-out guard on the INA219's bus voltage (default below 10.8 V for 0.3 s) now stops the pump instead (ADR-0009, amended 2026-11-14). See below | stock fw + unit |
| Water level | DYP-A01 ultrasonic | trigger GPIO26, echo GPIO19 | Stock: 30 µs trigger, 1 s timeout, keeps readings in 3–25 cm and takes the median of the last 6. In use on our 3.0, where a full tank reads 6.1 cm | stock fw + unit |
| Button | GPIO in | GPIO13 | pull-up, active low, falling edge, 80 ms debounce (stock). A single press switches the light (maintainer, 2026-12-31) | stock fw + unit |
| Over-temp alert | GPIO in | GPIO25 | PCT2075 OS output, **active low**: idle reads high on a real 3.0 (config register `0x00`, 32.6 °C). Stock requests a pull-down but the line still idles high; stock sets the over-temperature and hysteresis thresholds to 70 °C and only reports it | stock fw + unit |
| PCB temperature | I²C | 0x48 PCT2075 | reads ~47 °C with the lights at 100 % | stock fw |
| Pump power | I²C | 0x40 INA219 | 0.08 Ω shunt (stock calibration). Our 3.0 reads 0.93 A with the pump in water and 0.55–0.71 A dry, against 0.95 A on the pump's label | stock fw + unit |
| Air temp + humidity | I²C | 0x5C AM2320 (Gardyn 1.0/2.0) · 0x38 DHT20 (3.0, Studio) | Stock tries AM2320, then DHT20; our 3.0 uses the DHT20. AM2320 needs a wake-up write before it ACKs | stock fw |
| Upper camera | USB UVC | `/dev/seedypod/camera-upper` (udev, by USB port; `/dev/video0` fallback) | hub port `1-1.3`, confirmed with markers on our 3.0 | unit |
| Lower camera | USB UVC | `/dev/seedypod/camera-lower` (udev, by USB port; `/dev/video2` fallback) | hub port `1-1.4`, confirmed with markers on our 3.0 | unit |
| Controller | — | Pi Zero W (our 3.0) / Zero 2 W (4.0) | microSD boot; stock runs it at `force_turbo=1`, `over_voltage=6` | stock fw |

## Tank and pump, from two weeks of stock logs

The data is in `tests/fixtures/gardyn-gh30-stock-2024/`.


- Water distance runs from ~5.9 cm just after a fill to ~20 cm empty, falling about 1.3 cm a day.
- The pump draws ~10.6 W while it lifts water. From ~19.6 cm it loses prime and draws ~3.3 W, which makes pump power a usable dry-run signal.
- Stock schedules, as observed in the logs: lights at 100 % from 09:00 to 23:00; the pump for 5 min at 03:00, 09:00, 15:00 and 21:00.
- The pump's label reads **TD40A-1248A** brushless DC pump: 12 V DC, 950 mA (11.4 W rated), max head 430 cm, max flow 600 L/h, IPX8. The ~10.6 W measured while lifting sits just under that rating.
- Raw ultrasonic readings below 3 cm (the blind zone) were the common bad reading; 1 % of good ones read under 4.4 cm.

## Controller board, from a photo

On our Home 3.0 the top board is silkscreened **Rev1.5 PCB 11/2019**. It carries the SoC, the micro-SD slot, a mini-HDMI port, two micro-USB ports labelled `PWR IN` and `USB`, and connectors labelled `H2O IN` (2-pin) and `TEMP IN` (4-pin). It is stacked on a second board through the 40-pin GPIO header. The micro-USB port labelled `USB` carries the cameras: a USB-A plug feeds a small loose daughterboard beside it, silkscreened `HUB_V1.1`, which carries the `1a40:0801` hub, and thin wires from its two white connectors run to the cameras. The two cameras are `c499:0ac8` ("View Camera"). The hub doesn't enumerate on every boot, on stock or on seedypod: on stock it appeared on 3 of 5 logged boots. Those thin wires are the first thing to check for USB errors (`-71`) or torn frames: reseating them cured both on our unit. Why the hub misses some boots is still open ([handoff](../HANDOFF.md#the-usb-hub-the-one-open-fault)).

## Torn camera frames: a loose connector

On our 3.0 the upper camera (hub port `1-1.3`) gave torn frames: horizontal bands, split images and a solid green or grey block. It gave 0 good frames in 7 at 1280x960 and 2592x1944, and also failed at 320x240, 640x480 and 1920x1080. The lower camera passed 7 of 7 with the same settings on the same hub. The kernel logged `Failed to set UVC probe control : -71` for that port only, and basic control transfers failed too.

Lower resolutions didn't help, and neither did `uvcvideo quirks=128` or removing `snd_usb_audio`; stock falls back through lower resolutions and retries 5 times, so it may have been working around the same fault. It was a loose connection: after the connectors on the daughterboard were reseated on 2026-11-06, both cameras gave 7 of 7 clean frames with no `-71` errors, and later 10 of 10 on boots with the hub up. A torn frame is still a normal-looking JPEG on disk, and the `green-threshold` analyzer scored 7-13% green on empty pods from one. `fswebcam` re-encodes every frame, so the file can't show the damage; `hald` now checks the raw frame and refuses it ([Stills](hal.md#stills)).

## Known issue: USB hub missing at boot

On our 3.0 the hub came up on about 1 boot in 4 to 2 in 5. On a boot it misses,
`hprt0` reads `0x1c00`, which is SE1: both data lines high, which a healthy USB link
never holds. Toggling bus power, disabling the port and unbinding before a reboot all
failed, and binding `dwc_otg` again segfaulted the kernel. In a controlled series of
40 warm reboots, though, 7 found the hub late, at 123-151 s, after root hub re-probes
at about 90 and 111 s and without a reboot. Whether the wait or the re-probes did it
isn't settled. hald can reboot a bounded number of times, off by default until
that is ([USB recovery](hal.md#usb-recovery)); that works around the fault without
fixing it.
**Swap the Pi-to-hub cable next.**

## Model detection

DHT20 ACKs at 0x38 ⇒ Gardyn 3.0 or Studio; otherwise AM2320 ⇒ 1.0/2.0.
Studio tank ≈ 4 gal, Home ≈ 5 gal / 30 pods.

The Home 4.0 differs from the 3.0 in two known ways: a Pi Zero 2 W, and a different
pump connector (maintainer, from owners running seedypod on one, 2026-12-31). No
readings or diagnostics from a 4.0 are recorded here yet.

## Known failure modes (from upstream's issue tracker — these are our test cases)

- Pump safety scattered across callers (#108, #109, #114) → `PumpGuard` is the only path (ADR-0009).
- Guard used one ultrasonic ping while the alert used a median (#111) → median everywhere.
- PWM re-init on process start turns the light off (#131) → one long-lived daemon.
- Camera captures not serialized (#117); `fswebcam -S 2` overexposes (#143); exits 0 when unplugged (#144) → mutex, ≥10 skip frames, validate JPEG size.
- AM2320 doesn't answer `i2cdetect` (#142) → wake write before read.
- Shared MQTT identity across units (#130) → id from `/proc/cpuinfo` serial.

## Phase 1 checklist

1. Photograph both sides of the PCB, the Pi, header orientation, camera USB routing, PSU label → `docs/hardware/photos/`.
2. `dd` the stock microSD to an image (store off-repo).
3. Flash Raspberry Pi OS Lite 64-bit (Zero 2 W) with SSH/Wi-Fi/hostname preset.
4. `sudo i2cdetect -y 1`; run upstream's `distance.py`, `light.py --on`, `pump.py --on --speed 20` (5 s, water present), both cameras — as throwaway probes only. `hald --list-cameras` → record which USB port is the upper camera, so `hald --camera-rules` gets the default right.
5. Check the install steps on real Raspberry Pi OS, which the simulator and the installer tests can't:
   - **Camera ports:** `hald --list-cameras` names both cameras, and the generated udev rules put upper and lower on the right ports.
   - **Camera rules on arrival:** with no rules file, boot with the cameras off the bus, then bring them up. `journalctl -u seedypod-camera-rules` shows them pinned, and `/dev/seedypod/` fills without a rerun.
   - **Wi-Fi setup hotspot:** holding the button for 10 s opens `seedypod-setup-xxxx`, and joining a network from `http://10.42.0.1:3000/wifi` works (NetworkManager, polkit rule).
   - **Mosquitto:** `systemctl status mosquitto` is active with `/etc/mosquitto/conf.d/seedypod.conf`; `--mqtt-lan` opens 1884 with the printed password.
   - **SD card wear settings (ADR-0021):** after `install-hal`, `ls /etc/systemd/journald.conf.d/` shows `50-seedypod-volatile.conf` and `journalctl --header | grep -i 'file path'` points under `/run/log/journal`; `swapon --show` lists `/dev/zram0` and no `/var/swap`; `findmnt -no OPTIONS /` includes `noatime`. Reboot, then check all three again, and that `hald` and core come back. **Settings → Storage** shows a writes-per-day figure.
   - **Restore on a real card:** download a backup, reflash, run both installers, restore from **Welcome**. The helper runs through `sudo -n` and `systemd-run`, and the unit comes back with the same Home Assistant device. Then **Undo restore** and **Redo restore**.
6. Update this table with verified values and the model; file ADR-0008.
