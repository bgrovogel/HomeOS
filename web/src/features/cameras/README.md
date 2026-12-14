# Camera wall

The Development profile serves a synthetic camera wall at `/#cameras`. It exercises the legacy wall's snapshot tiles, dedicated viewer, live playback, playback failure fallback, retry, and release on close. In the Node dashboard, these behaviors start in `Household.html` and use the legacy server's media endpoints. The Angular preview uses only bundled fixture files.

The source is deliberately a silent, generated WebM clip and two generated PNG stills in `demo/`. They depict fictional scenes and contain no camera footage or identifiers. The Angular build copies them to `camera-demo/`. The viewer attaches one clip at a time, falls back when the clip cannot play within six seconds, and detaches the media when the dialog closes or the route goes away.

Real camera access depends on the paired-device authorization and media-route policies tracked under issue #9 and MIG-16.
