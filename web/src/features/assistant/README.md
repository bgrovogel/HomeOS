# Assistant feature

This feature renders Ask HomeOS: typed commands, on-device speech, browser timers and the review form for proposed calendar changes.

The API interprets each command without changing household data. Grocery additions and reviewed appointments are saved through their owning API endpoints. Timers stay in this browser. Speech uses the browser Web Speech API only when recognition runs on the device.
