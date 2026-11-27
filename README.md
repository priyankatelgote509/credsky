# SKY CRED

> Check the sky's credit score before you step out.

A lightweight, CRED-inspired weather dashboard built with plain HTML, CSS and vanilla JavaScript. It loads Mumbai on launch, lets you search any city, turns the current conditions into a plain-language "sky score", and exposes the live API response in a developer JSON viewer.

Live data: [WeatherAPI](https://www.weatherapi.com/) `current.json`.

**Live app:** https://credsky-delta.vercel.app

## Run locally

No build step, no dependencies.

1. Open `index.html` directly in a browser, **or** serve the folder:
   ```bash
   npx serve .
   ```
2. The app immediately requests Mumbai weather.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Semantic page structure, all UI regions and accessible labels |
| `styles.css` | Design system, layout, states, responsive rules |
| `app.js` | API integration, state, rendering, interpretation, error handling |

## API key

The WeatherAPI key lives in `app.js` under `CONFIG.apiKey`. The PRD explicitly requires a browser-only app with WeatherAPI, so the key is necessarily visible to the client. Per the PRD's security note, this is **not** treated as a secret. For production, proxy requests through a small serverless function and restrict the key.

## Interpretation logic

The personality is derived from temperature, condition text/code and wind speed. Overlaps resolve in this priority order:

1. Snow — **Snow Globe**
2. Rain / thunder / showers — **Rain Check**
3. `temp_c <= 10` — **Freeze Frame**
4. `temp_c >= 35` — **Sun Alert**
5. `wind_kph >= 30` or a wind condition — **Breezy Mode**
6. `12 <= temp_c <= 33` and humidity `<= 85` — **Perfect Day**
7. Otherwise — **Sky Watcher**

The sky score (10–99) is an app-generated pleasantness score derived from temperature, humidity, wind, UV, cloud cover and precipitation. It is clearly labelled as an interpretation, not a real credit score.

## Error handling

| Scenario | Behaviour |
| --- | --- |
| Empty input | Inline validation; no API request |
| City not found (code 1006) | "City not found" banner + Retry |
| Invalid/disabled key (2006/2008/2009, 401, 403) | API configuration error |
| Rate limit (2007, 429) | Temporary service error |
| Network failure | Connectivity message |
| 5xx | Service unavailable |
| Incomplete/unexpected payload | Generic error |
| Slow request | Loading bar + spinner; previous data stays visible |

Requests use `AbortController` plus a monotonically increasing sequence number, so a slow older response can never overwrite a newer search.

## Requirement coverage

- FR-01: Mumbai default, fetch on load, loading state, success and failure states.
- FR-02: Search button + Enter, empty validation, result update, failure message, repeated searches without reload.
- FR-03: Ten popular city chips, click to fetch, input sync, active highlight, full card update.
- FR-04: All values dynamic; °C, km/h, API condition icon, city-local time.
- FR-05: Five PRD personalities plus snow/fallback variants, priority order, dynamic updates.
- FR-06: Humidity / wind / UV cards; cloud, visibility, pressure, wind, °F and last-updated detail.
- FR-07: Formatted and raw JSON tabs, copy current view, scrollable panel, refreshed per response.
- FR-08: Full error matrix, retry action, no blanking of valid data, stale-response protection.
- FR-09: Desktop / laptop / tablet / mobile layouts, no horizontal overflow.
- FR-10: WeatherAPI `current.json`, `key` + `q` query parameters, live parsing.

## Testing checklist

- [ ] App opens with Mumbai and a populated card (no hardcoded weather).
- [ ] Search "Delhi" via button and via Enter; card and JSON update.
- [ ] Search "London"; local time reflects the city's timezone.
- [ ] Click each popular chip; chip highlight moves and only one stays active.
- [ ] Empty search shows inline validation and sends no request.
- [ ] Invalid city shows "City not found" with Retry.
- [ ] Offline/blocked network shows a connectivity message; existing data remains.
- [ ] Formatted/Raw tabs switch; Copy copies the visible representation.
- [ ] JSON panel scrolls; response matches the network payload.
- [ ] Layout holds at 1440, 1024, 768, 390 and 320 px with no horizontal scroll.
- [ ] Keyboard: Tab through search, chips, tabs, copy, retry; visible focus ring.
- [ ] `prefers-reduced-motion` disables animations.

## Deploy

Static site — any static host works. On Vercel, import the repo and keep the default settings (no framework, root directory `./`).

The current production deployment was created through the Vercel API because the Vercel account does not yet have a GitHub Login Connection. To make every push to `main` deploy automatically, connect `priyankatelgote509/credsky` under **Vercel → Project → Settings → Git** once.

## Test results

- Functional flows tested in Chromium against the live API: initial Mumbai load, button search, Enter search, chip selection, invalid city, empty input, network failure + retry, JSON tabs, copy, stale-response protection.
- No horizontal overflow measured at 390, 768, 1024 and 1440 px.
- Lighthouse: Accessibility 100, Best Practices 100, SEO 100.

