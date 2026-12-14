# Architecture and data flow

This guide follows one trip from driver input to colored routes. The backend owns the calculation; the frontend turns its response into an interactive map and comparison view.

## Request lifecycle

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#ffffff","primaryColor":"#eff5ff","primaryTextColor":"#162b48","primaryBorderColor":"#91b6e9","lineColor":"#58728f","fontFamily":"Inter, ui-sans-serif, system-ui","fontSize":"15px"}}}%%
sequenceDiagram
    autonumber
    actor Driver
    participant UI as React app
    participant API as Django API
    participant Geo as Nominatim + Valhalla
    participant Wx as Open-Meteo
    Driver->>UI: Enter trip and compare routes
    UI->>API: POST /api/plan
    API->>API: Validate fields and forecast window
    API->>Geo: Resolve US endpoints; request truck routes
    Geo-->>API: Coordinates, shapes, distance, duration
    API->>API: Build fixed analysis checkpoints + ETAs
    API->>Wx: Batch hourly forecasts for checkpoint coordinates
    Wx-->>API: Wind, rain, showers, snowfall by hour
    API->>API: Score points and segments; rank routes
    API->>API: Build 0–48h corridor frames
    API-->>UI: Routes, summaries, segments, frames
    UI-->>Driver: Map, cards, checkpoint list
```

Place suggestions take a separate `GET /api/places` path through Photon. The sample trip bypasses the live providers and uses fixed route geometry plus deterministic synthetic weather; it still runs through the same scoring and assembly code.

## Inputs and validation

The trip form sends origin and destination text, an ISO timestamp with an offset, load in pounds, display spacing (`10`, `25`, or `50` miles), and `live` or `demo` mode. `App.tsx` catches obvious mistakes before sending; `PlanInputSerializer` validates again at the API boundary. The API accepts a departure no more than 15 minutes in the past to allow request latency and no more than 13 days ahead. The picker disables dates outside the forecast window. Live endpoints must differ, and the routing result must be at most 1,600 miles.

## Route and weather calculation

1. **Resolve and route.** Nominatim converts each US place into coordinates. Valhalla is asked for fastest, shortest, and highway-avoiding truck routes. Equivalent shapes are deduplicated, so there may be fewer than three routes.
2. **Place analysis points.** On a trip with at most 480 requested points across routes, the analysis grid is every 5 miles. Longer trips use 10-mile points plus 25-mile offsets to fit the free forecast request budget. The destination is always included.
3. **Estimate arrival time.** For a point at mile `m` on a route of `D` miles with duration `T`, `ETA = departure + T × (m / D)`. This uses the provider's total drive time and assumes steady progress.
4. **Fetch the forecast.** Open-Meteo returns hourly wind speed, rain, showers, and snowfall for deduplicated coordinates. Requests use batches of 40 coordinates with at most two batches in flight. Forecasts are cached for five minutes; rate-limited batches get bounded retries.
5. **Match weather to ETA.** Wind is linearly interpolated between surrounding hours. Rain plus showers and snowfall are taken from the corresponding forecast hour; snowfall is converted to inches if needed.
6. **Score and summarize.** Wind, rain, and snow each receive a level from the [threshold table](../README.md#risk-and-recommendation). The point receives the highest level. Each road interval receives the higher risk of its two endpoints. Its length contributes to `miles_by_risk` and the distance-weighted average.
7. **Choose a route.** Routes with a No Travel point cannot be recommended. Remaining routes are ordered by severe miles, high miles, average risk, then drive time. This is a risk-first recommendation, not a claim that a route is safe to drive.

### Why checkpoint spacing does not change the colors

The `10 / 25 / 50 mi` control chooses which **regular** checkpoints appear in the list. It does not change the analysis grid, interval colors, risk totals, heatmap, or recommendation. A higher-risk point between two regular checkpoints is also shown as a `risk_alert`. All scored points remain in the API response as `analysis` points so the frontend can map them accurately. On long trips the analysis grid itself is wider; the response includes a notice.

### 48-hour corridor view

For each hour from departure through hour 48, the planner rechecks weather at the route's fixed 25-mile subset and returns coordinates with risk scores. The frontend renders those 49 frames as a heatmap. This view answers “what is the weather risk across the corridor at this selected time?” Route colors answer “what will this truck likely encounter at each point's estimated arrival time?” These are different time views.

## Response and map contract

| Field | Meaning in the UI |
| --- | --- |
| `routes[].geometry` | Simplified route shape used for the map. |
| `routes[].checkpoints[]` | Mile, position, ETA, weather, risk, and `display_kind` (`regular`, `risk_alert`, or `analysis`). |
| `routes[].risk_segments[]` | Road geometry between two analysis points with the interval's risk level. These are the colored line sections. |
| `routes[].summary.miles_by_risk` | Distance by level, derived from the same intervals as `risk_segments`. |
| `recommended_route_id` | Selected route, or `null` if all options contain No Travel conditions. |
| `recommendation_reason` | Human-readable explanation of the selection or lack of one. |
| `heatmap.frames[]` | `hour` 0–48 and `[longitude, latitude, score]` points for that hour. |
| `notice` | Sampling, provider-route-count, or sample-data disclosure when applicable. |

All routes have risk-colored segments. The selected line is drawn more prominently; choosing a route changes focus, not its score. MapLibre GL renders the lines and forecast overlay on an OpenFreeMap basemap. The response is typed in `frontend/src/domain.ts` and fetched by `frontend/src/plannerApi.ts`.

## Boundaries and failure behavior

| Boundary | Behavior |
| --- | --- |
| Invalid input | Django REST Framework returns `400`; the frontend shows field or request feedback. |
| Ambiguous or missing US place | Geocoding returns a readable provider error. City/state suggestions reduce ambiguity. |
| No truck route or provider outage | The API returns a readable `502` error; it does not invent a live route. |
| Missing or exhausted forecast | The plan fails explicitly rather than treating missing values as low risk. |
| No eligible route | The response still shows candidate routes but has no recommendation. |
| Fewer than three distinct routes | Available routes are shown, with a notice. |

The public services and forecast are external dependencies. In-process caching and bounded concurrency limit repeat traffic, but neither makes a public endpoint reliable at production scale. No trip records are stored; Django's configured SQLite database is in memory.

## Code map and verification

| Area | Main files | Responsibility |
| --- | --- | --- |
| HTTP and validation | `backend/planner/http.py` | API endpoints, input rules, error responses. |
| Provider adapters | `backend/planner/sources.py` | Geocoding, truck routing, forecast requests and normalization. |
| Route geometry | `backend/planner/route_shape.py` | Checkpoint placement, ETA, map simplification, colored segments. |
| Risk policy | `backend/planner/hazards.py` | Thresholds, route summaries, recommendation order. |
| Orchestration | `backend/planner/trip_builder.py` | Live/sample plan assembly and 48-hour frames. |
| Client | `frontend/src/App.tsx`, `TripForm.tsx`, `RouteResults.tsx`, `RouteMap.tsx` | Form, results, selection, map interaction. |

Run `DJANGO_DEBUG=true .venv/bin/python manage.py test` from `backend/` for boundary, ranking, spacing-invariance, segment-consistency, and API tests. Run `pnpm build` from `frontend/` for type checking and a production bundle. Live-provider behavior still requires a networked smoke test because public data changes independently of this code.
