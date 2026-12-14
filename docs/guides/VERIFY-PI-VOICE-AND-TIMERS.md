# Verify HomeOS voice and timers on a Raspberry Pi 5

Use an authorized HomeOS HTTPS test preview with sample data that the Pi can reach. The standard Development preview binds to the HomeOS computer's loopback address. If that is the only preview running, arrange the isolated HTTPS test endpoint before starting the browser checks. Keep the test results with [MIG-14](../../MIGRATION.md#remaining-parity-and-rollout). The rollout rehearsal in MIG-18 also checks the panel after a restart.

## Prepare the Pi

1. Install Raspberry Pi OS (64-bit) with a desktop. Connect the Pi to Ethernet and attach a display, microphone, and speakers. Use the desktop audio controls to select the intended input and output devices. [Raspberry Pi kiosk setup](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)
2. Open the test preview's HTTPS address in Chromium using the browser profile intended for the panel. Verify that the browser trusts the certificate. Complete the checks in a normal window before enabling full-screen kiosk startup.
3. Open **Ask HomeOS** and select **Speak**. Allow microphone access if prompted. The browser may download the US English recognition pack on first use. Browser support and the language pack determine whether HomeOS offers voice or falls back to typing. [MDN on-device speech](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)

## Run the checks

| Check | Expected result |
| --- | --- |
| Type `Set a timer for 10 seconds called Tea` and select **Run**. Pause, resume, then let the timer expire with the display on. | The countdown holds while paused and continues after resuming. The speakers play one chime and the finished timer remains visible until dismissed. |
| Start a 60-second timer, then reload before it finishes. | The timer resumes showing time until its original deadline. |
| Select **Speak** and say “Add test apples to my grocery list.” If the session is still active, select **Stop listening**. | The transcript appears for review. The grocery list changes once, after **Run**. Remove the test entry afterward. |
| Deny microphone permission and try **Speak** again. | HomeOS explains that voice input is unavailable. Type a timer command to confirm the fallback works. Restore the intended site permission afterward. |

Record the Pi OS and Chromium versions, the result of each check, and the wording of any fallback message. If the browser falls back to typing during the voice check, record the audio and timer results independently and leave voice recognition pending. Keep household names, addresses, and recordings out of the report.
