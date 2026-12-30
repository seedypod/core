---
type: "Decision record"
title: "ADR 0012: Deployment and trust model"
description: "Tarball releases with hald binaries, systemd units, LAN-only trust with an opt-in API key for MCP."
status: "stable"
generated: {"by": "claude/fable-5.1", "at": "2026-10-31T06:30:00+00:00"}
sources: [{"resource": "https://github.com/sleepypod/core", "title": "sleepypod/core (conventions and ADR precedents)"}]
---

# ADR 0012: Deployment and trust model

**Status:** Accepted
**Date:** 2026-10-31

## Decision

- `main` releases via semantic-release with `seedypod-core.tar.gz` and the
  cross-built `hald` binaries attached; `dev` keeps a rolling `dev-latest`.
- `scripts/install` (core) and `scripts/install-hal` (daemon) set up systemd
  units; `scripts/deploy` ships a local build over SSH.
- **LAN-only trust.** tRPC, REST, MCP and the WebSocket stream have no
  authentication by default. An optional API key (settings) is asked of
  non-loopback clients of `/api/mcp` only; loopback is always exempt so
  scripts on the unit keep working. Core makes no outbound connections except
  to brokers the operator configures.
- **Amended 2026-12-30.** The key used to guard all of `/api/*`, which locked
  the web UI out of its own unit: a browser never sends it. It now keeps
  stray assistants off MCP and is no boundary against the LAN, where tRPC and
  REST offer the same operations without it, including changing the key. On a
  network you don't trust, block the unit's port at the router.
- MQTT credentials are stored in plaintext in `device_settings`, for the
  reasons [sleepypod](https://sleepypod.github.io/core/settings/mqtt/) ADR 0019 gives: anyone with the database already owns
  the unit.
