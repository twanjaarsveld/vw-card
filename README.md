# VW Bridge Card for Home Assistant — v1.1.0

A separate Lovelace card adapted from [Tesla Card by Twan Jaarsveld](https://github.com/twanjaarsveld/tesla-card), for [VW Bridge](https://github.com/twanjaarsveld/VWbridge).

- Battery percentage, range, charge limit and odometer.
- Climate on/off; hold AC for the target temperature.
- Charging start/stop; hold Charge for the charge limit.
- Charging power (kW), speed (km/h) and remaining time while actively charging.
- Model and color selection with live preview: ID.3, ID.4, ID.5, ID.7 and ID. Buzz; nine paint choices plus a custom color picker.
- Visual charging/climate state. The card waits for confirmed VW Bridge state, without optimistic changes.
- No doors, windows, trunk, current/amps or unsupported cabin temperature controls.
<img width="1306" height="1591" alt="Screenshot_20261227_185858_Home Assistant" src="https://github.com/user-attachments/assets/b4a43136-781d-460e-81ae-49d3fccf03f1" />

## Install

1. Download this repository via **Code → Download ZIP** and extract it. Copy **vw-bridge-card.js** and the **images/** folder to `/config/www/community/vw-bridge-card/`.
2. In Home Assistant, go to **Settings → Dashboards → ⋮ → Resources** (enable Advanced Mode in your HA profile if necessary).
3. Add a JavaScript module resource: `/local/community/vw-bridge-card/vw-bridge-card.js?v=110`.
4. Refresh the browser/dashboard. Add **VW Bridge Card** from the card picker and select your VW Bridge device. If exactly one matching VW Bridge exists, it is selected automatically.

Manual YAML:

```yaml
type: custom:vw-bridge-card
```

With a specific device ID or custom car photo:

```yaml
type: custom:vw-bridge-card
device_id: YOUR_HA_DEVICE_ID
image: /local/my-vw.png
```

## Car appearance

Open the card editor and select **Car model** and **Car color**. Select **Custom color** to choose your own paint color using a color picker. The editor shows a preview. The default remains a blue ID.4, so existing dashboards work without changes.

Optional YAML:

```yaml
type: custom:vw-bridge-card
model: id5
color: red
```

Allowed model values: `id3`, `id4`, `id5`, `id7`, `idbuzz`.

Allowed colors: `blue`, `white`, `silver`, `grey`, `black`, `red`, `green`, `orange`, `yellow`, `custom`. For a custom color add `custom_color: "#6438a1"`. If an `image` URL is configured it overrides the built-in model/color; clear that URL to use the selection again.

The included vehicle illustrations are generated, not actual photos of your vehicle. Colors are rendered from the blue base images with localized paint tinting and approximate the chosen color, not exact Volkswagen factory paint codes. Model and color selections change the card appearance only, never the VW Bridge commands or entity selection.

## Upgrade from 1.0.0

Replace the existing JavaScript file and copy the entire images directory into the existing card folder. Update your existing resource URL by appending `?v=110` (or replacing an existing query string). Reload the dashboard. No new resource, MQTT configuration, or card is required.

## Manual entity mapping (optional)

Most users can use the device selector. If you have renamed entities, device lookup uses the entity registry's VW Bridge unique IDs and falls back to known names. You can explicitly override individual entities:

```yaml
type: custom:vw-bridge-card
entities:
  battery: sensor.vw_bridge_battery
  range: sensor.vw_bridge_range
  odometer: sensor.vw_bridge_odometer
  climate: climate.vw_bridge_air_conditioning
  charge_limit: number.vw_bridge_charging_limit
  charging: binary_sensor.vw_bridge_charging
  charge_start: button.vw_bridge_start_charging
  charge_stop: button.vw_bridge_stop_charging
  charge_power: sensor.vw_bridge_charging_power
  charge_speed: sensor.vw_bridge_charging_speed
  charge_time: sensor.vw_bridge_remaining_charging_time
```

These are example IDs; use your actual IDs. Optional status fields: `busy`, `ready`, `connection`, `charging_status`. Missing or unknown readings display —. Only confirmed climate and charging states toggle the respective controls.

Requires VW Bridge with Home Assistant MQTT discovery and climate/charging controls enabled. The card uses Home Assistant's existing service calls; no API credentials are required.

For keyboard users, focus either action and use Shift+Enter or ArrowDown to open settings. On a mouse, right-click also opens settings.

## License

MIT. Original Tesla Card design and source by Twan Jaarsveld; adapted for VW Bridge.
