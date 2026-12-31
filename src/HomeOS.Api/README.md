# HomeOS API

This project hosts versioned HTTP endpoints and adapts Core behavior to persistence and external services.

It depends on [HomeOS Core](../HomeOS.Core/README.md). Hosting profiles, the isolated Swagger reference and the local preview commands are in [the engineering guide](../../ENGINEERING.md).

Local and Hybrid require a paired browser. See [device pairing](../../ENGINEERING.md#device-pairing), including the recovery commands.

## Dashboard layouts

`GET /api/v1/household/layouts` returns the display scope and available profiles.
GET and PUT under `/api/v1/household/layouts/{owner}` read and replace a
profile's presentation within the current household. Use the last revision
(empty on first write). HTTP 409 requires reconciliation. Profile removal
clears its shared collection in the same transaction. See the
[display workflow](../../MIGRATION.md#ui-06-display-and-profile-layouts).

## Home Assistant link targets

Pasting a long-lived Home Assistant token is off by default, because the token carries all of that user's rights. Set `HomeOS__HomeAssistant__AllowManualToken=true` to allow new manual links; a link saved earlier keeps working.

Home Assistant runs on the home network, so a link may point at private LAN, loopback and local-name addresses. HomeOS refuses cloud metadata and other non-service targets: 169.254.0.0/16 (including 169.254.169.254), fe80::/10, fd00:ec2::/32, the unspecified, multicast and broadcast addresses, and the metadata host names. The check applies to the saved address, to `HomeOS:HomeAssistant:Url` at startup, and to every address a name resolves to when the connection opens, which covers DNS answers that change later. Only http and https are accepted, addresses with credentials are refused, and redirects are never followed. Loopback stays allowed so the isolated test Home Assistant works. These routes also depend on the Host and Origin guard for DNS rebinding.
