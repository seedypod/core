---
type: "Decision record"
title: "ADR 0037: Temporary SSH on Seedypod OS"
description: "Use a QR code shown to the upper camera to authorize a short diagnostic shell without removing the microSD card."
status: "draft"
generated: {"by": "openai/codex", "at": "2027-01-01T22:52:21+00:00"}
sources:
  - resource: "./0026-web-update.md"
    title: "ADR 0026: Web update"
  - resource: "../INSTALLATION.md"
    title: "Installation and temporary SSH"
---

# Temporary SSH on Seedypod OS

Status: proposed

A tower can be assembled without a human login. Reaching the card later can
mean dismantling a full tank. A button alone would give every LAN client a
shell because the web app has no owner authentication.

Accept physical presentation of a fresh challenge and public key to the upper
camera as consent. The challenge is public. The camera supplies the entire
key. Check the socket belongs to the HAL account before accepting a frame.
Any person who can see the UI and present a QR can authorize access. Do not
use this design for a publicly accessible tower. Fingerprints help detect a
mistake after enrollment. They cannot authenticate the HTTP interface.

Use a dedicated account and listener. Keep the login key in volatile storage.
Stop the whole service group after fifteen minutes and revoke access on an
update or rollback. Keep regular SSH independent. A shell can read public
files and consume resources, so constrain it with systemd. Verify networking,
termination of open sessions, and camera performance on the target image
before release. This feature cannot install software or repair a failed OS.
