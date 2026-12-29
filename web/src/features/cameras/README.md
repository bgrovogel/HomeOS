# Camera wall

The Development profile serves a synthetic camera wall at `/#cameras`. It exercises the legacy wall's snapshot tiles, dedicated viewer, live playback, playback failure fallback, retry, and release on close. In the Node dashboard, these behaviors start in `Household.html` and use the legacy server's media endpoints. The Angular preview uses only bundled fixture files.

The source is deliberately a silent, generated WebM clip and two generated PNG stills in `demo/`. They depict fictional scenes and contain no camera footage or identifiers. The Angular build copies them to `camera-demo/`. The viewer attaches one clip at a time, falls back when the clip cannot play within six seconds, and detaches the media when the dialog closes or the route goes away.

Real camera access depends on the paired-device authorization and media-route policies tracked under issue #9 and MIG-16.

## Local camera pilot access

The Local profile accepts either temporary pairing or explicit trust. In **Settings → Home Assistant → Camera pilot access**, enter the one-time code. For a dedicated display select **Trust this display** before **Pair this browser**. Leave it unchecked for a one-hour session in the original tab. Restarting the API ends temporary sessions.

For setup, supply a fresh random 24-byte hexadecimal code through the private launch environment as `HomeOS__CameraPilot__PairingCode`. Keep codes out of configuration files, logs and Git. One code works once per process during its first five minutes. Set `HomeOS__CameraPilot__Enabled=true` for normal Local starts without an enrollment code. Set it to false to turn off the pilot. Keep the approved camera list configured.

Trust covers the approved cameras in every tab of this browser profile on this exact origin. Anyone using that profile can see those cameras. Return to **Camera pilot access → Remove camera access** on the display to revoke it. Revoke before clearing site data or retiring the browser. Removal persists across restarts. Other displays keep their approvals. The relay closes active streams during removal, so another viewer may need to reopen playback.

Keep the same regular browser profile, scheme, hostname, port, household and key ring across restarts. HomeOS requires both a path-limited HttpOnly cookie and a separate origin-specific random proof. The proof uses local storage for trusted profiles and tab storage otherwise. The server protects household-specific digests in the private key directory outside database backups. It renews the trusted cookie for a year when Settings or the camera list loads. Private browsing, deleting browser data or keys, and browser eviction can require a new code. Automatic browser data clearing is unsuitable for a dedicated wall. An older key-directory backup could restore grants revoked after the backup. For emergency removal of all display approvals, stop the host, move only the matching household's `camera-displays-*.bin` file out of the key directory, then restart. Keep the data protection keys in place.

The viewer remains loopback only. Cookies share a hostname across ports, so other services on that hostname must be trusted. LAN panels need the separate authentication and HTTPS rollout.

To test a real feed, the operator also supplies one or more permitted Home Assistant camera entities through the private comma-separated launch setting `HomeOS__CameraPilot__AllowedEntities`. The single-camera `HomeOS__CameraPilot__AllowedEntity` setting is still accepted. The selected camera's name can appear in the wall. Its upstream URL and credentials stay on the server.

The Local wall uses the pinned light build of hls.js to play Home Assistant's HLS stream. Only the issued stream's playlist and media paths are relayed. On cameras without native HLS, **Watch image stream** reads the paired multipart image relay. The relay sends bounded JPEG or PNG frames to the browser and closes the provider request when the viewer closes or pairing is revoked. The viewer closes the stream on navigation or on **Close camera**, supports an authenticated snapshot fallback, and allows retry. The pilot stays on loopback. Two tiles can play simultaneously, each with independent fallback and close behavior. Opening a third in the paired wall returns the oldest player to its thumbnail and preserves the other stream. Idle tiles show thumbnails immediately and refresh every 15 seconds while the tab is visible. Use **Arrange cameras** to drag tiles by their handles or move them with **Earlier** and **Later**. Set each tile to **Compact** or **Full width**. The layout is saved in the browser on this screen and can be reset from the same controls. Narrow screens keep one column. Wall-panel authorization and device-specific playback controls remain in the camera backlog.

### Overview camera widget

On a Local pilot with camera access enabled, open **Overview → Cameras → Choose cameras** and check the feeds to pin. Use **Panel order → Cameras widget position** to move the widget. **Display settings → Cameras width** sets it to Compact or Full, and **Show Cameras on Overview** toggles visibility. **Reset layout** restores the layout, and **Clear camera pins** removes the selections.

Under **Choose cameras**, set **Open pinned cameras with** to **Live feed** or **Snapshot**. The browser saves this preference for the current screen. Selecting a thumbnail focuses that feed on the Cameras page. Snapshot mode shows the current preview with playback available when you choose it. The wall uses the same session, playback limits and fallback as any other camera tile. Overview refreshes only the pinned previews while the widget is visible. Pins contain opaque keys and are saved in this browser. Camera access still requires pairing this tab through Home Assistant Settings.

### Stream recovery

After live video starts, the paired tile checks the playback clock. If the clock stops moving for 30 seconds, HomeOS closes the stream and requests a snapshot. This also applies when you leave playback paused for 30 seconds. Select **Retry live** to reconnect. A camera can send a static picture with advancing timestamps and still count as active.

If a paired image stream stops delivering frames for 30 seconds, HomeOS removes the frozen image and requests a snapshot. **Retry live** reconnects even if the snapshot fails. If pairing has expired, pair the browser again in Settings. This deadline measures arrivals from the image relay. A camera sending repeated copies of the same picture still counts as active.
