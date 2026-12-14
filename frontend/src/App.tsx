import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Crosshair,
  Layers3,
  Navigation2,
  Pencil,
  Route as RouteIcon,
} from "lucide-react";
import type { PlanRequest, PlanResponse, RiskLevel } from "./domain";
import { createPlan } from "./plannerApi";
import TripForm, { type TripDraft } from "./TripForm";
import RouteResults, { type SheetLevel } from "./RouteResults";
import { dateTime, riskLabel } from "./presentation";

const RouteMap = lazy(() => import("./RouteMap"));
const levels: RiskLevel[] = ["low", "moderate", "high", "severe", "no_travel"];

function nextDeparture() {
  const next = new Date(Date.now() + 2 * 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${next.getFullYear()}-${two(next.getMonth() + 1)}-${two(next.getDate())}T${two(next.getHours())}:${two(next.getMinutes())}`;
}

function initialDraft(): TripDraft {
  return {
    origin: "",
    destination: "",
    departure: nextDeparture(),
    load: "28000",
    spacing: 25,
  };
}

function requestFrom(draft: TripDraft, mode: "live" | "demo"): PlanRequest {
  const origin = draft.origin.trim();
  const destination = draft.destination.trim();
  if (!origin || !destination)
    throw new Error("Enter both a starting city and a destination.");
  if (
    mode === "live" &&
    origin.toLocaleLowerCase() === destination.toLocaleLowerCase()
  )
    throw new Error("Choose two different places for this trip.");
  const departure = new Date(draft.departure);
  if (Number.isNaN(departure.getTime()))
    throw new Error("Choose a valid departure date and time.");
  const timeUntil = departure.getTime() - Date.now();
  if (timeUntil <= 0) throw new Error("Choose a future departure time.");
  if (timeUntil > 13 * 24 * 60 * 60 * 1000)
    throw new Error(
      "Choose a departure within the next 13 days of available forecasts.",
    );
  const load = Number(draft.load);
  if (!Number.isInteger(load) || load < 0 || load > 80000)
    throw new Error("Enter a load weight between 0 and 80,000 lb.");
  return {
    origin,
    destination,
    departure_at: departure.toISOString(),
    load_lbs: load,
    checkpoint_miles: draft.spacing,
    mode,
  };
}

export default function App() {
  const [draft, setDraft] = useState<TripDraft>(initialDraft);
  const [mode, setMode] = useState<"live" | "demo">("live");
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedCheckpointIndex, setSelectedCheckpointIndex] = useState<
    number | null
  >(null);
  const [view, setView] = useState<"route" | "forecast">("route");
  const [forecastHour, setForecastHour] = useState(0);
  const [recenterToken, setRecenterToken] = useState(0);
  const [sheetLevel, setSheetLevel] = useState<SheetLevel>("compact");
  const [editing, setEditing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previousResult, setPreviousResult] = useState(false);
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const selectedRoute = useMemo(
    () =>
      plan?.routes.find((route) => route.id === selectedRouteId) ??
      plan?.routes[0] ??
      null,
    [plan, selectedRouteId],
  );
  const highestMappedRisk = selectedRoute
    ? ([...levels]
        .reverse()
        .find((level) => selectedRoute.summary.miles_by_risk[level] > 0) ??
      "low")
    : null;

  async function run(requestedMode = mode, requestedDraft = draft) {
    if (busy) return;
    setError(null);
    try {
      const payload = requestFrom(requestedDraft, requestedMode);
      setBusy(true);
      const result = await createPlan(payload);
      setPlan(result);
      setMode(requestedMode);
      setSelectedRouteId(
        result.recommended_route_id ?? result.routes[0]?.id ?? null,
      );
      setSelectedCheckpointIndex(null);
      setView("route");
      setForecastHour(0);
      setSheetLevel("compact");
      setEditing(false);
      setPreviousResult(false);
      setRecenterToken((value) => value + 1);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not compare routes. Please try again.",
      );
      if (plan) setPreviousResult(true);
    } finally {
      setBusy(false);
    }
  }

  function trySample() {
    const sample: TripDraft = {
      origin: "Kansas City, MO",
      destination: "Denver, CO",
      departure: nextDeparture(),
      load: "28000",
      spacing: 25,
    };
    setDraft(sample);
    setMode("demo");
    void run("demo", sample);
  }

  function startLive() {
    setMode("live");
    setDraft(initialDraft());
    setPlan(null);
    setSelectedRouteId(null);
    setSelectedCheckpointIndex(null);
    setPreviousResult(false);
    setError(null);
    setEditing(true);
  }

  function chooseRoute(id: string) {
    setSelectedRouteId(id);
    setSelectedCheckpointIndex(null);
    setSheetLevel("compact");
  }

  function chooseCheckpoint(index: number) {
    setSelectedCheckpointIndex(index);
    setView("route");
    setSheetLevel("half");
  }

  const forecastTime = plan
    ? new Date(
        new Date(plan.heatmap.base_time).getTime() + forecastHour * 3_600_000,
      ).toISOString()
    : "";

  return (
    <div
      className={`app-root ${plan ? "has-plan" : "no-plan"} ${editing ? "editing" : "reviewing"} sheet-${sheetLevel}`}
    >
      <header className="app-header">
        <div className="brand-lockup">
          <span className="brand-icon">
            <Navigation2 size={19} strokeWidth={2.6} />
          </span>
          <span>
            Route<span className="brand-light">desk</span>
          </span>
        </div>
        <div className="header-context">WEATHER-AWARE TRUCK ROUTING</div>
        {plan && (
          <div
            className={`header-source ${plan.mode === "demo" ? "sample" : ""}`}
          >
            <span />
            {plan.mode === "demo" ? "Sample conditions" : "Live forecast"}
          </div>
        )}
      </header>

      <div className="workspace">
        <aside className="setup-rail" aria-label="Plan a trip">
          <TripForm
            draft={draft}
            mode={mode}
            busy={busy}
            error={error}
            onChange={setDraft}
            onSubmit={() => void run()}
            onTrySample={trySample}
            onStartLive={startLive}
            onCloseMobile={plan ? () => setEditing(false) : undefined}
          />
        </aside>

        <main className="map-panel" aria-label="Trip map and forecast">
          {(!mobile || plan) && (
            <Suspense
              fallback={<div className="map-loading">Loading map…</div>}
            >
              <RouteMap
                plan={plan}
                selectedRouteId={selectedRouteId}
                selectedCheckpointIndex={selectedCheckpointIndex}
                view={view}
                forecastHour={forecastHour}
                recenterToken={recenterToken}
                sheetLevel={sheetLevel}
                active={!editing || !mobile}
                onSelectRoute={chooseRoute}
                onSelectCheckpoint={chooseCheckpoint}
              />
            </Suspense>
          )}

          {plan ? (
            <>
              <div className="map-topbar">
                <div
                  className="map-view-switch"
                  role="group"
                  aria-label="Map view"
                >
                  <button
                    type="button"
                    className={view === "route" ? "active" : ""}
                    aria-pressed={view === "route"}
                    onClick={() => setView("route")}
                  >
                    <RouteIcon size={16} /> Route risk
                  </button>
                  <button
                    type="button"
                    className={view === "forecast" ? "active" : ""}
                    aria-pressed={view === "forecast"}
                    onClick={() => {
                      setView("forecast");
                      setSheetLevel("compact");
                    }}
                  >
                    <Layers3 size={16} /> 48h forecast
                  </button>
                </div>
                <button
                  type="button"
                  className="map-recenter"
                  onClick={() => setRecenterToken((value) => value + 1)}
                  aria-label="Recenter map on route"
                >
                  <Crosshair size={18} />
                </button>
              </div>
              <div className="map-bottom-controls">
                {view === "forecast" && (
                  <div className="forecast-control">
                    <div className="forecast-control-title">
                      <span>CORRIDOR FORECAST</span>
                      <strong>{dateTime(forecastTime)}</strong>
                    </div>
                    <p>
                      Conditions across the corridor at this time, separate from
                      route ETA risk.
                    </p>
                    <div className="slider-line">
                      <span>0h</span>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={1}
                        value={forecastHour}
                        onChange={(event) =>
                          setForecastHour(Number(event.target.value))
                        }
                        aria-label="Forecast hours after departure"
                      />
                      <span>48h</span>
                    </div>
                  </div>
                )}
                <div className="map-legend">
                  <div className="legend-heading">
                    {view === "route"
                      ? "RISK AT CHECKPOINT ETA"
                      : "FORECAST EXPOSURE ACROSS THE CORRIDOR"}
                  </div>
                  {view === "route" ? (
                    <>
                      <div className="legend-items">
                        {levels.map((level) => (
                          <span key={level}>
                            <i className={`risk-swatch risk-${level}`} />
                            {riskLabel[level]}
                          </span>
                        ))}
                      </div>
                      <small>
                        Each stretch uses the higher risk at its two
                        checkpoints. Thinner lines are other routes; stripes
                        mean No Travel.
                      </small>
                    </>
                  ) : (
                    <div className="forecast-gradient">
                      <span>Lower</span>
                      <i />
                      <span>Higher</span>
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="mobile-edit-trip"
                onClick={() => setEditing(true)}
              >
                <Pencil size={15} /> Edit trip
              </button>
              {selectedRoute && (
                <div className="map-route-chip">
                  {selectedRoute.recommended && <small>BEST CHOICE</small>}
                  <strong>{selectedRoute.name}</strong>
                  {view === "route" && highestMappedRisk && (
                    <span className="map-risk-status">
                      <i className={`risk-swatch risk-${highestMappedRisk}`} />
                      {Math.round(
                        selectedRoute.summary.miles_by_risk[highestMappedRisk],
                      )}{" "}
                      mi {riskLabel[highestMappedRisk].toLowerCase()} risk
                    </span>
                  )}
                  {plan.routes.length > 1 && (
                    <span className="map-route-hint">
                      {view === "route"
                        ? "Select a thinner line to compare."
                        : "Select another route to compare."}
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="map-invitation">
              <span className="invitation-icon">
                <RouteIcon size={25} />
              </span>
              <span className="section-overline">THE ROUTE VIEW</span>
              <h2>Your options, all in one place.</h2>
              <p>
                Plan a trip to see alternate routes, conditions at each
                checkpoint, and the safest choice.
              </p>
            </div>
          )}
        </main>

        {plan && selectedRouteId && (
          <RouteResults
            plan={plan}
            selectedRouteId={selectedRouteId}
            selectedCheckpointIndex={selectedCheckpointIndex}
            onSelectRoute={chooseRoute}
            onSelectCheckpoint={chooseCheckpoint}
            onEditTrip={() => setEditing(true)}
            sheetLevel={sheetLevel}
            onSheetLevelChange={setSheetLevel}
            previousResult={previousResult}
          />
        )}
      </div>
    </div>
  );
}
