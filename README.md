# Route desk

Weather-aware truck route comparison for the Spotter full-stack assessment. Enter two US locations, a departure time, load weight, and checkpoint spacing. The planner compares distinct truck routes using the forecast expected when the truck reaches each checkpoint. A 0–48 hour corridor view shows how risk changes after departure.

The included Kansas City → Denver sample uses labeled synthetic weather so the scoring rules can be reviewed without network calls. **Live trip** uses public routing and forecast services and requires no API key or card.

## Try it

Open [the live app](https://route-desk-weather-web.vercel.app/). Enter two US cities in the **From** and **To** fields. Suggestions open as you type; choose a city and state to avoid ambiguity. Choose a departure time, load weight, and checkpoint display spacing, then select **Compare routes**. The map and comparison panel show the recommended route and alternatives. Select a route or checkpoint to focus it on the map. Switch to **48h forecast** to inspect the corridor heatmap at a selected time. On a phone, expand the result sheet to compare routes and inspect regular and extra risk checkpoints. **Try a sample trip** loads Kansas City → Denver with clearly labeled simulated weather.

Public providers can reject ambiguous places or unavailable truck routes. Use a city and state (for example, `New York, NY`) when a short place name does not resolve. The live API is at [route-desk-weather-api.vercel.app](https://route-desk-weather-api.vercel.app/api/status).

## Run locally

Use Python 3.11+ and Node 20+.

```sh
cd backend
uv venv .venv --python python3
uv pip install -r requirements.txt --python .venv/bin/python
DJANGO_DEBUG=true .venv/bin/python manage.py runserver
```

In another terminal:

```sh
cd frontend
pnpm install
pnpm dev
```

Open http://localhost:5173. Vite proxies `/api` to Django at `127.0.0.1:8000`. To test the backend: `cd backend && DJANGO_DEBUG=true .venv/bin/python manage.py test`. For a frontend production build: `cd frontend && pnpm build`.

## How a plan is made

1. Photon suggests US places while typing. Nominatim resolves the selected origin and destination when the trip is submitted.
2. Valhalla calculates truck-accessible fastest, shortest, and highway-avoiding routes. Duplicate routes are dropped; some origin/destination pairs may therefore yield fewer than three options.
3. Risk is assessed on a fixed grid of 5-mile points when a trip fits the free forecast service's request budget. Longer trips use 10-mile points plus 25-mile offsets and show a notice. The analysis grid is chosen for the trip, independent of the selected checkpoint spacing. The 10, 25, and 50-mile control changes which regular checkpoints are listed. An extra risk check appears when a regular interval would hide a higher-risk point. Arrival time is estimated from the route's total travel duration. All routes show risk colors on the map, with the selected route drawn thicker.
4. Open-Meteo hourly wind, rain, showers, and snowfall forecasts are fetched for the fixed risk grid. Wind is interpolated between forecast hours. Hourly precipitation is associated with the corresponding hour.
5. Each risk point receives the highest risk from wind, rain, or snow. An interval takes the higher risk of its two endpoints, and miles are tallied by risk level. The API also returns geometry for each scored interval, so every colored road line uses the same risk levels as its route summary. Load weight can raise wind risk.
6. Routes with any No Travel checkpoint are excluded. Remaining routes are ranked by severe miles, high miles, average mile-weighted risk, then drive time.
7. The fixed 25-mile subset is evaluated at each hour from departure through 48 hours for the corridor heatmap.

The API is `GET /api/status`, `GET /api/places?q=...`, and `POST /api/plan`. Each route includes its fixed analysis checkpoints, marked `regular`, `risk_alert`, or `analysis` by `display_kind`, and `risk_segments` entries with `start_mile`, `end_mile`, `level`, and `geometry`. Example request:

```json
{
  "origin": "Kansas City, MO",
  "destination": "Denver, CO",
  "departure_at": "2026-12-15T14:00:00Z",
  "load_lbs": 28000,
  "checkpoint_miles": 25,
  "mode": "live"
}
```

## Risk rules

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Wind (mph) | <25 | 25–<35 | 35–<45 | 45–<55 | ≥55 |
| Rain (in/hr) | <0.10 | 0.10–<0.25 | 0.25–<0.50 | 0.50–1.00 | >1.00 |
| Snow (in/hr) | <0.5 | 0.5–<1.0 | 1.0–<2.0 | 2.0–3.0 | >3.0 |

At 45–<55 mph wind, a load over 30,000 lb becomes No Travel. At 35–<45 mph, a load over 40,000 lb becomes Severe.

## Scope and safeguards

The API validates input length, load, date, spacing, US location, and a 1,600-mile maximum route length. City suggestions require three characters, pause while typing, and are cached briefly. The UI distinguishes route risk at checkpoint ETA from a corridor forecast at a fixed time, and lists regular and extra risk checkpoints alongside the map. It has no accounts, user data store, or exposed provider credentials. Production requires a Django secret and explicit host/CORS settings. Provider errors return clear messages without internal stack traces.

This is an assessment app, not dispatch advice. It assumes constant progress along each route and has no stops, traffic prediction, road closures, or cargo-specific restrictions. The public Photon, Nominatim, and FOSSGIS Valhalla instances are fair-use demo services without a production uptime guarantee. For real dispatch traffic, run dedicated instances or use an appropriate commercial provider. Open-Meteo's free API is for noncommercial use. The map uses OpenFreeMap vector tiles with OpenStreetMap attribution and requires no key.

## Deployment

The `backend/` directory is a zero-config Django project for Vercel. Configure `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` for its deployment. The `frontend/` directory is a Vite project; configure `VITE_API_BASE_URL` with the backend origin before building it. No provider key is needed.
