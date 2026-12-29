# HomeOS project decisions

## Household experience

- Run HomeOS on a computer that can stay on around the clock. Pilot one wired Raspberry Pi 5 touch station and validate display, microphone, speakers, and kiosk recovery before buying more. See the [station shopping list](../Shopping.md).
- Keep one dashboard for family schedules, groceries, meals and recipes, profiles, chores, rewards, voice commands, devices, cameras, and the 3D house.
- Let the household move, resize, hide, and reset supported dashboard panels through the interface. Preserve settings per screen and provide touch and keyboard controls.
- Profiles support adding and removing people, editing names and pictures, and preserving their shared records after removal. Assign calendars and user-facing items to the correct family member. Start with Google, Apple, and Outlook calendar support.
- Manage calendar, Home Assistant, camera, and device connections in HomeOS settings. Expose add, test, update, and disconnect actions to household administrators. Persist connection details locally on the server.
- Prefer live camera views with graceful fallback when a stream is unavailable. Keep UniFi Protect as the recording system and Home Assistant as the device integration layer. See the [local inventory](LOCAL-REFERENCES.md) and [device integration backlog](../BACKLOG.md#ha).
- Use installation configuration for location and time zone. Record household-specific choices in the [local references](LOCAL-REFERENCES.md).
- Use the [3D reference](HOUSE-3D.md) when correcting and animating the floor plan.

## Recommended integration defaults

- Pair each wall panel with a short-lived, single-use code generated in HomeOS settings. Use HTTPS for panel traffic, narrowly scoped permissions for cameras, and revocable sessions. Keep administration separate from kiosk access. [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet)
- Use on-device browser speech with typing as the first-release fallback. Verify microphone permission, language pack availability, and recognition on a physical Pi 5. [MDN on-device speech](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)
- Make Home Assistant account sign-in the default. Keep manual tokens as an explicit local administrator fallback, turned off unless the server sets `HomeOS__HomeAssistant__AllowManualToken=true` (owner decision on [issue #55](https://github.com/bgrovogel/HomeOS/issues/55)). Use HTTPS for connections carrying credentials across the LAN. Same-host loopback can use HTTP. During migration, the manual fallback in Settings also allows a trusted network HTTP link after explicit confirmation. A pasted token sent over plain HTTP to another computer needs that explicit confirmation. A server address the administrator configures with `HomeOS__HomeAssistant__Url` is used as configured, including plain HTTP. Saved links continue to refresh. Use server-side credentials and opaque camera keys. The browser never receives camera entity identifiers, and favorites follow an opaque per-device identifier. Another device with no friendly name still shows its entity identifier as its name. [Home Assistant authentication](https://contributors.home-assistant.io/core/internals/auth-api/)

## Engineering and rollout

- Angular, TypeScript, ASP.NET Core, C#, and NUnit are the approved stack. Keep the modular monolith suitable for local hosting and preserve a path to stateless hosted capabilities. See [engineering standards](../STANDARDS.md) and [hosting profiles](../ENGINEERING.md#hosting-profiles).
- Test a failing behavior before implementing it, verify each coherent change, and record it in the [migration tracker](../MIGRATION.md). Keep the detailed rules in [testing conventions](../TESTING.md) and the entry point for coding agents in [AGENTS.md](../AGENTS.md).
- Logging and operational metrics are local by default. Keep household usage analytics separate, with an explicit purpose, consent, and retention.
- Finish feature parity and an isolated rehearsal before cutover. Live changes require owner approval. Stop the migration schedule after verified cutover and recovery, and notify the owner.
