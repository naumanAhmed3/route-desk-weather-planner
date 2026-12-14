import { useRef } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock3,
  MapPin,
  Navigation2,
  Wind,
  Droplets,
  Snowflake,
  ShieldCheck,
} from "lucide-react";
import type { PlanResponse, RoutePlan, RiskLevel } from "./domain";
import {
  compactPlace,
  dateTime,
  duration,
  highestRiskIndex,
  riskLabel,
  shortDateTime,
} from "./presentation";

export type SheetLevel = "compact" | "half" | "expanded";

interface ResultProps {
  plan: PlanResponse;
  selectedRouteId: string;
  selectedCheckpointIndex: number | null;
  onSelectRoute: (id: string) => void;
  onSelectCheckpoint: (index: number) => void;
  onEditTrip: () => void;
  sheetLevel: SheetLevel;
  onSheetLevelChange: (level: SheetLevel) => void;
  previousResult: boolean;
}

const riskOrder: RiskLevel[] = [
  "low",
  "moderate",
  "high",
  "severe",
  "no_travel",
];

function recommendationCopy(plan: PlanResponse) {
  const best = plan.routes.find(
    (route) => route.id === plan.recommended_route_id,
  );
  if (!best) return plan.recommendation_reason;
  const riskMiles = best.summary.miles_by_risk;
  if (!riskMiles.moderate && !riskMiles.high && !riskMiles.severe) {
    return `Forecast risk is low across all ${Math.round(best.distance_miles)} miles. Estimated drive ${duration(best.duration_minutes)}.`;
  }
  if (!riskMiles.high && !riskMiles.severe) {
    return `${Math.round(riskMiles.moderate)} miles have moderate risk, with no high or severe stretches. Estimated drive ${duration(best.duration_minutes)}.`;
  }
  return `Recommended for this departure: ${best.summary.severe_miles} severe miles and ${best.summary.high_miles} high-risk miles. Estimated drive ${duration(best.duration_minutes)}.`;
}

function RouteCard({
  route,
  active,
  onSelect,
}: {
  route: RoutePlan;
  active: boolean;
  onSelect: () => void;
}) {
  const riskMiles = route.summary.miles_by_risk;
  const shownRisks = riskOrder
    .filter((level) => riskMiles[level] > 0)
    .reverse()
    .slice(0, 2);
  return (
    <button
      type="button"
      className={`route-option ${active ? "active" : ""}`}
      onClick={onSelect}
      aria-pressed={active}
    >
      <span className="route-option-head">
        <span className="route-option-title">{route.name}</span>
        {route.recommended && (
          <span className="recommend-tag">
            <ShieldCheck size={13} /> Best choice
          </span>
        )}
        {route.summary.no_travel && (
          <span className="blocked-tag">No Travel</span>
        )}
      </span>
      <span className="route-option-meta">
        <span>
          <strong>
            {Math.round(route.distance_miles).toLocaleString()} mi
          </strong>
          <small>Distance</small>
        </span>
        <span>
          <strong>{duration(route.duration_minutes)}</strong>
          <small>Drive</small>
        </span>
        <span>
          <strong>{shortDateTime(route.arrival_at)}</strong>
          <small>Arrival</small>
        </span>
      </span>
      <span
        className="risk-bar"
        aria-label={riskOrder
          .map((level) => `${riskLabel[level]} ${riskMiles[level] ?? 0} miles`)
          .join(", ")}
      >
        {riskOrder.map((level) => (
          <span
            key={level}
            className={`risk-${level}`}
            style={{
              width: `${Math.max(0, ((riskMiles[level] ?? 0) / route.distance_miles) * 100)}%`,
            }}
          />
        ))}
      </span>
      <span className="route-option-foot">
        {shownRisks.map((level) => (
          <span key={level}>
            <i className={`risk-swatch risk-${level}`} />
            {Math.round(riskMiles[level])} {riskLabel[level].toLowerCase()} mi
          </span>
        ))}
        <ArrowRight size={16} aria-hidden="true" />
      </span>
    </button>
  );
}

export default function RouteResults({
  plan,
  selectedRouteId,
  selectedCheckpointIndex,
  onSelectRoute,
  onSelectCheckpoint,
  onEditTrip,
  sheetLevel,
  onSheetLevelChange,
  previousResult,
}: ResultProps) {
  const selected =
    plan.routes.find((route) => route.id === selectedRouteId) ?? plan.routes[0];
  const standout = selected ? highestRiskIndex(selected) : 0;
  const point = selected?.checkpoints[selectedCheckpointIndex ?? standout];
  const dragStart = useRef<number | null>(null);
  const movedWithDrag = useRef(false);

  const moveSheet = (up: boolean) => {
    const levels: SheetLevel[] = ["compact", "half", "expanded"];
    const index = levels.indexOf(sheetLevel);
    onSheetLevelChange(levels[Math.max(0, Math.min(2, index + (up ? 1 : -1)))]);
  };

  return (
    <aside
      className={`results-panel sheet-${sheetLevel}`}
      aria-label="Route comparison and checkpoints"
    >
      <div
        className="sheet-grip-row"
        onPointerDown={(event) => {
          dragStart.current = event.clientY;
          movedWithDrag.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (dragStart.current !== null) {
            const distance = event.clientY - dragStart.current;
            if (Math.abs(distance) > 35) {
              movedWithDrag.current = true;
              moveSheet(distance < 0);
            }
          }
          dragStart.current = null;
        }}
        onPointerCancel={() => {
          dragStart.current = null;
          movedWithDrag.current = false;
        }}
        onClick={() => {
          if (movedWithDrag.current) {
            movedWithDrag.current = false;
            return;
          }
          moveSheet(sheetLevel !== "expanded");
        }}
      >
        <button
          type="button"
          className="sheet-grip"
          aria-label={
            sheetLevel === "expanded"
              ? "Collapse route details"
              : "Expand route details"
          }
        />
        <button type="button" className="sheet-expand-label">
          {sheetLevel === "compact"
            ? "View routes"
            : sheetLevel === "half"
              ? "More details"
              : "Show map"}
          {sheetLevel === "expanded" ? (
            <ChevronDown size={15} />
          ) : (
            <ChevronUp size={15} />
          )}
        </button>
      </div>
      <div className="results-scroll">
        <div className="journey-overview">
          <div className="result-overline">
            YOUR TRIP {plan.mode === "demo" && <span>· SAMPLE CONDITIONS</span>}
          </div>
          <div className="journey-title">
            <span>
              <small>FROM</small>
              <strong>{compactPlace(plan.origin.label)}</strong>
            </span>
            <ArrowRight size={19} aria-hidden="true" />
            <span>
              <small>TO</small>
              <strong>{compactPlace(plan.destination.label)}</strong>
            </span>
          </div>
          <div className="journey-times">
            <span>
              <Clock3 size={15} /> Depart {dateTime(plan.departure_at)}
            </span>
            {selected && <span>Arrive {dateTime(selected.arrival_at)}</span>}
          </div>
          <div className="time-zone-note">
            Times shown in your device time zone
          </div>
          {plan.notice && plan.mode === "live" && (
            <div className="plan-notice">{plan.notice}</div>
          )}
          {previousResult && (
            <div className="stale-note">
              Showing the previous result. Your latest request did not complete.
            </div>
          )}
          <button
            type="button"
            className="edit-trip-button"
            onClick={onEditTrip}
          >
            Edit trip <ArrowRight size={15} />
          </button>
        </div>

        <div
          className={`recommendation ${plan.recommended_route_id ? "" : "unsafe"}`}
        >
          <span className="recommendation-icon">
            <Navigation2 size={19} />
          </span>
          <div>
            <span className="result-overline">RECOMMENDATION</span>
            <strong>
              {plan.recommended_route_id
                ? (plan.routes.find(
                    (route) => route.id === plan.recommended_route_id,
                  )?.name ?? "Best route")
                : "No route avoids No Travel conditions"}
            </strong>
            <p>{recommendationCopy(plan)}</p>
          </div>
        </div>

        <section className="results-section">
          <div className="result-section-head">
            <h2>Compare routes</h2>
            <span>
              {plan.routes.length} option{plan.routes.length !== 1 ? "s" : ""}
            </span>
          </div>
          <div className="route-options">
            {plan.routes.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                active={route.id === selected?.id}
                onSelect={() => onSelectRoute(route.id)}
              />
            ))}
          </div>
          <details className="ranking-explainer">
            <summary>How is the best route chosen?</summary>
            <p>
              Routes with No Travel conditions are excluded. The others are
              ranked by fewest severe miles, then high-risk miles, average risk,
              and drive time.
            </p>
          </details>
        </section>

        {selected && point && (
          <section className="results-section checkpoint-section">
            <div className="result-section-head">
              <h2>Weather checkpoints</h2>
              <span>Every {plan.checkpoint_miles} mi + risk checks</span>
            </div>
            <div className="checkpoint-feature">
              <div className="checkpoint-feature-top">
                <span className="result-overline">
                  {selectedCheckpointIndex === null
                    ? "HIGHEST RISK ON THIS ROUTE"
                    : "SELECTED CHECKPOINT"}
                </span>
                <span className={`risk-badge risk-${point.risk.level}`}>
                  {riskLabel[point.risk.level]}
                </span>
              </div>
              <strong>Mile {point.mile.toLocaleString()}</strong>
              <p>
                ETA {dateTime(point.eta)}
                {point.risk.drivers.length
                  ? ` · ${point.risk.drivers.join(", ")} ${point.risk.level === "low" ? "conditions" : "risk"}`
                  : " · no elevated weather risk"}
              </p>
              <div className="weather-values">
                <span>
                  <Wind size={17} />
                  <strong>{point.weather.wind_mph}</strong>
                  <small>mph wind</small>
                </span>
                <span>
                  <Droplets size={17} />
                  <strong>{point.weather.rain_in_hr}</strong>
                  <small>in/hr rain</small>
                </span>
                <span>
                  <Snowflake size={17} />
                  <strong>{point.weather.snow_in_hr}</strong>
                  <small>in/hr snow</small>
                </span>
              </div>
            </div>
            <div className="checkpoint-list" aria-label="All route checkpoints">
              {selected.checkpoints.map((checkpoint, index) =>
                checkpoint.display_kind === "analysis" ? null : (
                  <button
                    type="button"
                    key={`${selected.id}-${index}`}
                    className={
                      selectedCheckpointIndex === index
                        ? "checkpoint-row active"
                        : "checkpoint-row"
                    }
                    onClick={() => onSelectCheckpoint(index)}
                  >
                    <span
                      className={`checkpoint-pin risk-${checkpoint.risk.level}`}
                    >
                      <MapPin size={12} />
                    </span>
                    <span className="checkpoint-mile">
                      Mile {checkpoint.mile.toLocaleString()}
                      {checkpoint.display_kind === "risk_alert" && (
                        <small className="checkpoint-alert">
                          Extra risk check
                        </small>
                      )}
                    </span>
                    <span className="checkpoint-time">
                      {shortDateTime(checkpoint.eta)}
                    </span>
                    <span
                      className={`checkpoint-risk risk-${checkpoint.risk.level}`}
                    >
                      {riskLabel[checkpoint.risk.level]}
                    </span>
                  </button>
                ),
              )}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
