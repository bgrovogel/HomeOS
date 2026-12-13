# HomeOS · Providence

Open Providence.html in a WebGL-capable browser with three.min.js in the same folder. No server or internet connection is required. Home.html provides the lightweight fallback.

Drag to orbit, scroll to zoom or use the touch buttons. Select a room to fly in. Tour cycles through eight viewpoints. Use Overview to return. All switches, temperatures and scenes are simulations. Camera feeds are disconnected.

The cutaway uses the mirrored sketch for relative placement. The survey takes precedence for the property and exterior. Wall heights, doors, furniture and finishes are illustrative. Do not use this model for installation dimensions.

## Photo notes

Start in the family room. Take one level, landscape 1x photo from each corner, then a reverse view from the kitchen island and a view from the patio door. Include floor and ceiling edges. Record island length and ceiling height with units. Keep raw photos, plans and device credentials outside Git.

Uses Three.js r160 under the MIT license. See THREE-LICENSE.txt.

## Guided interior views

Choose Walk for an eye-level perspective. Use the arrows beside the viewpoint name or the keyboard arrow keys to move between five stops. Drag to look around, use plus and minus to zoom, and press Escape or Overview to leave. Evening activates warm simulated lights. The interior shell is designed for the open living area only.

## Household dashboard

Use Node 22 or newer. On a new checkout run npm ci --ignore-scripts. Start Start-HomeOS.cmd and leave the window open. Open http://127.0.0.1:4177/ on this computer. Use Ctrl+C in the server window to stop it. The address only accepts local connections. There is no account authentication or automatic startup. Keep this service off the network.

Add names under Family members. Names organize the shared calendar and do not restrict access. Local events stay here. In Connections choose the owner and paste an ICS feed URL. Google secret iCal URLs, Apple public webcal links and Outlook published ICS links are intended for one-way sync. Anyone with a published link may read your events. Prefer a separate family calendar. Refresh runs every ten minutes and covers event start dates from the past week through the next 92 days. Multi-day entries appear on their start date. Do not commit subscription links.

Add a recipe with one ingredient per line. Select a date, expand the recipe and choose Plan dinner. Add ingredients skips identical lines and reopens purchased items. Data is stored under private/house.json with one previous revision. Back up that folder separately. private/connections.json contains plaintext credentials. Protect access to this Windows account and do not share that file.

## Home Assistant OS on Windows

Follow https://www.home-assistant.io/installation/windows/ for the current VirtualBox instructions. Download VirtualBox and the official Home Assistant OS VDI from that guide. Extract the VDI. Create a Linux 64-bit VM with 2 CPUs and 4 GB memory, enable EFI and attach the extracted disk as an existing disk. Select Bridged Adapter and the active Ethernet interface. Boot and visit http://homeassistant.local:8123 or use the VM address on port 8123. Create an owner account and add devices under Settings > Devices & services. The PC and VM need to stay awake.

For HomeOS create a dedicated non-admin Home Assistant user and generate a long-lived access token in that user's profile. Enter it only in the local dashboard under Smart home. Prefer HTTPS. The dashboard polls supported device states every 30 seconds. The token itself may allow additional actions, even though this app only reads states. Revoke it in Home Assistant when retiring the connection.
