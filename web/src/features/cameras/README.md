# Camera wall

The Development profile serves a synthetic camera wall at `/#cameras`. It exercises the legacy wall's snapshot tiles, dedicated viewer, live playback, playback failure fallback, retry, and release on close. In the Node dashboard, these behaviors start in `Household.html` and use the legacy server's media endpoints. The Angular preview uses only bundled fixture files.

The source is deliberately a silent, generated WebM clip and two generated PNG stills in `demo/`. They depict fictional scenes and contain no camera footage or identifiers. The Angular build copies them to `camera-demo/`. The viewer attaches one clip at a time, falls back when the clip cannot play within six seconds, and detaches the media when the dialog closes or the route goes away.

Real camera access depends on the paired-device authorization and media-route policies tracked under issue #9 and MIG-16.

## Local camera pilot access

The Local profile can opt in to one camera-viewer browser session. The operator supplies a randomly generated 24-byte hexadecimal code to the API process as `HomeOS__CameraPilot__PairingCode` at startup. Supply it through the local launch environment. Keep it out of configuration files, logs, and Git. Generate a fresh random code for every enabled start, including restarts. Each API process accepts that code only once and for at most five minutes. Enter it in **Settings → Home Assistant → Camera pilot access**.

The browser session expires after one hour. **Remove camera access** revokes it immediately. Restarting the API discards the old session. The current loopback-only binding stays in place, and the cookie is limited to the camera pilot paths. Cookies are scoped to the hostname, so services on the same hostname at another port can receive a cookie on a matching path. The local pairing pilot therefore assumes other services on that hostname are trusted. Live media needs a reviewed authorization boundary that accounts for this limitation. Both the cookie and a per-tab proof are required for camera requests. Use the same browser tab you paired. The proof stays in that tab's session storage and is sent only to HomeOS's camera API. To test a real feed, the operator also supplies one permitted Home Assistant camera entity through the private launch setting `HomeOS__CameraPilot__AllowedEntity`. The selected camera's name can appear in the wall. Its upstream URL and credentials stay on the server.

The Local wall uses the pinned light build of hls.js to play Home Assistant's HLS stream. Only the issued stream's playlist and media paths are relayed. The viewer closes the stream on navigation or on **Close camera**, supports an authenticated snapshot fallback, and allows retry. This one-camera pilot stays on loopback. Multiple live tiles, reduced-rate image streams, and wall-panel access remain tracked in the existing camera backlog.
