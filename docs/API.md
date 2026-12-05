# Local API Contract

Base URL: `http://localhost:8081`

## `GET /api/health`

Returns service health and the current chart schema version.

## `GET /api/features`

Returns explicit feature flags. A `false` value means the capability is not available and must not be represented as implemented.

## `POST /api/chart`

Request fields: `dob` (`YYYY-MM-DD`), `time` (24-hour `HH:MM`), `place`, `utcOffset`, and optionally `latitude` plus `longitude`. Explicit coordinates take precedence over the local city table.

Successful output contains schema and rule versions, UTC instant, coordinates, ayanamsa, Lagna, Moon sign, Nakshatra/Pada, Dasha hierarchy, nine Graha placements, foundational derived facts and the sixteen personalized charts under `divisionalCharts`. The top-level `mahadasha` alias is retained for compatibility with the existing UI.

Validation failures use HTTP 422 with `error` and `details`. Malformed JSON uses HTTP 400. Requests are limited to 64 KB.

## `POST /api/transits`

Accepts `date`, `time`, `place` or explicit coordinates, and `utcOffset`. It returns a deterministic Lahiri sidereal transit snapshot containing the selected UTC instant, transit Lagna, Moon/Nakshatra and nine Graha placements with longitude, speed, sign and whole-sign house. The browser renders the same response in rectangular and circular animated views.
