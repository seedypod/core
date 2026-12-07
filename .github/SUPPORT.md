# Support

Open an issue with:

- **Gardyn model** (1.0 / 2.0 / 3.0 / Studio) and which Pi is inside (Zero W / Zero 2 W / other).
- **Versions and logs**: run `seedypod-logs --bundle` on the unit (over SSH, no `sudo`) and attach the `.txt` file it names. It holds the versions, the USB and service state and the recent logs, with Wi-Fi names, addresses and keys replaced; read it over before you post it. No zips.
- If the unit has no `seedypod-logs` yet (it comes with an update from **Settings → Update**; [Debugging](../docs/DEBUGGING.md) has the one command that adds it): `hald --version`, the core version from the footer of the web UI, `journalctl -u hald -n 200 --no-pager` and `journalctl -u seedypod-core -n 200 --no-pager`, pasted as text.
- Whether the stock Gardyn firmware image was backed up (it should be; see `docs/INSTALLATION.md`).
