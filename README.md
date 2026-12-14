# Route desk

**Weather-aware truck route comparison.** Route desk estimates the weather a truck will encounter when it reaches each part of a route, scores that exposure, and compares truck routes. It is a Spotter assessment project with a live mode and a clearly labeled synthetic sample.

[Open the app](https://route-desk-weather-web.vercel.app/) · [API status](https://route-desk-weather-api.vercel.app/api/status) · [Architecture guide](docs/architecture.md)

## Driver workflow

1. Enter two US cities, a departure date and time, and load weight in pounds. City suggestions help disambiguate places; dates outside the 13-day forecast window are disabled.
2. Choose **10, 25, or 50 miles** for the spacing of regular checkpoints in the results, then compare routes.
3. Read the colored route lines, risk miles, travel times, recommendation, and checkpoint details. Select a route or checkpoint to focus the map.
4. Switch to the **48h forecast** view to see how weather changes across the corridor after departure.

**Try a sample trip** runs Kansas City, MO → Denver, CO with deterministic simulated weather and no provider calls. The UI labels it as sample data. Live trips use public geocoding, routing, and forecast providers; no API key or payment card is required for this demo.

## Architecture at a glance

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#ffffff","primaryColor":"#eef4ff","primaryTextColor":"#142642","primaryBorderColor":"#9bb9ef","lineColor":"#55739b","fontFamily":"Inter, ui-sans-serif, system-ui","fontSize":"15px"}}}%%
flowchart LR
    subgraph client["01  Driver experience · React / TypeScript"]
        form["Trip form<br/>cities · departure · load · display spacing"]
        view["Route cards + MapLibre map<br/>risk lines · checkpoints · 48h view"]
    end
    subgraph api["02  Planning API · Django / DRF"]
        validate["Validate request<br/>POST /api/plan"]
        build["Build truck routes<br/>and fixed analysis grid"]
        score["Forecast at checkpoint ETA<br/>score · summarize · rank"]
        result["Return one plan<br/>routes · segments · heatmap"]
    end
    subgraph providers["03  Public data providers"]
        photon["Photon<br/>place suggestions"]
        nominatim["Nominatim<br/>US geocoding"]
        valhalla["Valhalla<br/>truck routes"]
        meteo["Open-Meteo<br/>hourly forecasts"]
    end
    form --> validate --> build --> score --> result --> view
    form -. "GET /api/places" .-> photon
    build --> nominatim
    build --> valhalla
    score --> meteo
    classDef input fill:#eaf4ff,stroke:#4b8fcb,color:#102c4d,stroke-width:2px;
    classDef compute fill:#f0ecff,stroke:#8672c2,color:#241d4d,stroke-width:2px;
    classDef output fill:#e6f7ef,stroke:#479778,color:#143c30,stroke-width:2px;
    classDef external fill:#f5f7fa,stroke:#9aa9bc,color:#263950,stroke-width:1px;
    class form,validate input;
    class build,score compute;
    class result,view output;
    class photon,nominatim,valhalla,meteo external;
```

The backend produces scores, colored road segments, summaries, and the recommendation from one analysis grid. The frontend renders the result; switching display spacing cannot silently change the answer. The [architecture guide](docs/architecture.md) follows a request through the calculations and response.

## Run locally

Requirements: **Python 3.11+**, **Node 20+**, `uv`, and `pnpm`.

```sh
cd backend
uv venv .venv --python python3
uv pip install -r requirements.txt --python .venv/bin/python
DJANGO_DEBUG=true .venv/bin/python manage.py runserver
```

In a second terminal:

```sh
cd frontend
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies `/api` to Django on `127.0.0.1:8000`. Verification commands:

```sh
cd frontend && pnpm build
cd backend && DJANGO_DEBUG=true .venv/bin/python manage.py test
```

## API contract

| Endpoint | Purpose |
| --- | --- |
| `GET /api/status` | Reports live-mode availability and sample trip. |
| `GET /api/places?q=Aus` | Returns up to seven distinct US place suggestions. Queries shorter than three characters return an empty list. |
| `POST /api/plan` | Returns scored routes, map segments, recommendation, and 49 hourly corridor frames. |

Example request (use a future departure within 13 days):

```json
{
  "origin": "Kansas City, MO",
  "destination": "Denver, CO",
  "departure_at": "2026-12-20T14:00:00Z",
  "load_lbs": 28000,
  "checkpoint_miles": 25,
  "mode": "live"
}
```

`departure_at` is an ISO 8601 timestamp with an offset. `mode` is `live` or `demo`. The response contains `routes[]`, `recommended_route_id` (possibly `null`), `recommendation_reason`, `heatmap.frames[]`, and `notice`. Each route contains `checkpoints[]`, `risk_segments[]`, and `summary.miles_by_risk`. See the [response contract](docs/architecture.md#response-and-map-contract).

## Risk and recommendation

The backend evaluates wind, rain, and snow separately and assigns each checkpoint the **highest** of the three levels. Boundaries are covered by tests.

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Wind, mph | `<25` | `25–<35` | `35–<45` | `45–<55` | `≥55` |
| Rain + showers, in/hr | `<0.10` | `0.10–<0.25` | `0.25–<0.50` | `0.50–1.00` | `>1.00` |
| Snow, in/hr | `<0.5` | `0.5–<1.0` | `1.0–<2.0` | `2.0–3.0` | `>3.0` |

Wind at `45–<55 mph` becomes **No Travel** above `30,000 lb`; wind at `35–<45 mph` becomes **Severe** above `40,000 lb`. Each road interval takes the higher risk of its two endpoints. The API sums miles by level and ranks eligible routes by **fewest severe miles**, then **fewest high miles**, then **lowest distance-weighted average risk**, then **shortest drive time**. A route with any No Travel checkpoint is ineligible; if every route is ineligible, no route is recommended.

## Scope and limitations

- The API validates text length, distinct live endpoints, load (`0–80,000 lb`), departure time, allowed spacing, and a `1,600-mile` route limit. It returns readable validation/provider errors without stack traces.
- The app has no accounts or persisted trip store. Production requires `DJANGO_SECRET_KEY`, explicit `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS`; the frontend uses `VITE_API_BASE_URL`. No provider secret is shipped to the browser.
- Checkpoint ETA assumes steady progress based on provider drive time. It does not model stops, traffic changes, closures, or cargo-specific restrictions. Risk between sampled points may be missed; long trips use a wider analysis grid and show a notice.
- Public Photon, Nominatim, and Valhalla endpoints are assessment-demo dependencies, not a production uptime promise. Open-Meteo's free service has noncommercial-use limits. The map uses OpenFreeMap tiles with OpenStreetMap attribution. Production dispatch use needs provider agreements, monitoring, and stronger vehicle constraints.

## Deployment

Deploy `backend/` as Django and `frontend/` as Vite. Set `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` on the API; set `VITE_API_BASE_URL` to the API origin for the frontend build. The backend Vercel configuration allows up to 60 seconds for a planning request.
