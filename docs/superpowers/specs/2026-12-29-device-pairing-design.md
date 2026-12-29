# One hub with paired screens (issue #9)

Status: **approved** by the owner on December 29, 2026, including the recovery, backup and availability points.

## Why

The legacy dashboard admits only the browser its launcher opened. The new API admits any program on its computer. The household also wants to use HomeOS from a phone and from Raspberry Pi screens, without letting anyone else in.

## Goals

- One hub holds the data. Every paired screen can view and manage everything.
- Only devices a household member has approved can read or change anything.
- A lost or retired device can be removed.
- Traffic on the home network is encrypted.
- No paid services, accounts or domain names.

## Not in scope

- Access from outside the home. A free private network such as Tailscale could be added later without opening the router.
- Accounts, passwords or PINs for people.
- Several hubs, or copies that synchronize.
- Securing the operating systems. That gets its own checklist (below).

## Approaches considered

| Approach | Trade-off | Choice |
| --- | --- | --- |
| One hub, paired screens | One place for data; screens need the hub switched on | **Chosen** by the owner |
| A copy on every Pi, synchronized | Works if one computer is off, but needs sync and conflict handling | Rejected: much more work |
| Internet access with sign-in | Reachable anywhere, but exposed to anyone | Rejected: invites outsiders |

## Design

**Hub.** Any computer that stays on. It starts on the current Windows PC and can move to a Pi later. The API serves the built web client itself, so screens need only one address.

**Pairing.**
1. A paired screen (Settings, then Devices with access) shows a one-time code. The first code is shown on the hub itself.
2. The new device opens HomeOS, enters the code and a name such as "Kitchen Pi".
3. The hub gives it a secret kept in a cookie the page's scripts cannot read. The hub stores only a digest.

A code works once, for five minutes, and repeated wrong guesses are refused for a while.

**Recovery.** A command run on the hub issues a new code, so losing every paired device never locks the household out. Another removes all devices at once, for a stolen phone when no other screen is at hand.

**Access.** Every API route requires a paired device. The exceptions are pairing itself, the health check, the web client's files and the Home Assistant sign-in return. A test lists every route, so a new one cannot be left open by mistake. The existing origin and host checks stay.

**Removal.** Settings lists paired devices with their names and last use. Removing one takes effect on its next request and closes its camera streams. A device unused for 90 days must pair again.

**Network.** Listening on the home network is a setting, off by default. When on, the hub refuses to start without encryption and pairing, and never serves plain HTTP to the network. Nothing is forwarded from the router.

**Encryption.** The hub creates its own certificate authority. Each phone and Pi installs its certificate once. The hub is reached by its computer name ending in `.local`.

**Availability.** The hub starts after a restart without anyone signing in and is set not to sleep. A screen that cannot reach it says so and does not present old data as current.

**Backups.** The hub backs up its data and keys every day to a second drive or computer, and a restore is rehearsed on a copy before the switch-over (OPS-05).

**Cameras.** The app-wide pairing replaces the separate camera pilot pairing.

**Preview.** The synthetic Development preview stays on this computer only, without pairing.

## What pairing does not protect

A program running on the hub under the same user account can read the hub's files. Pairing stops other devices, other browser profiles and web pages, not malicious software already on the hub.

## Delivery

Each step ships and is reviewed on its own.

1. **Pairing on one computer.** Closes the gap with the legacy dashboard. Nothing is opened to the network.
2. **Home network.** The hub serves the client over encrypted connections, starts by itself and stays awake; a phone pairs.
3. **Pi screens.** Kiosk setup, and the operating system checklist: automatic updates, locked-down remote login, firewall allowing only HomeOS.

Switching over from the legacy dashboard needs step 1 and a rehearsed backup and restore.

## Checks

- Tests written first: unpaired requests refused on every route; used, expired and guessed codes refused; removed devices refused; the network setting refusing to start without encryption.
- Independent security review of each step (QA-13).
- On real devices: trusting the certificate and finding the `.local` name on the owner's phone and a Pi. These are untested assumptions. If either fails, step 2 is revisited.

## Relation to ADR 003

Issue #9 mentions a draft ADR 003 that is not in this repository and was not read for this design. From the issue's summary, this design keeps its device pairing and deny-by-default ideas and leaves out its accounts, PINs and audit log. Device pairing and removal are written to the application log.

## Calls made here, open to correction

- Every paired device can do everything, including device actions added later. Restricting children's screens would be a later step.
- The current PC is the first hub.
- Devices expire after 90 days without use.
