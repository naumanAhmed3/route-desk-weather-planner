import type { RiskLevel, RoutePlan } from "./domain";

export const riskLabel: Record<RiskLevel, string> = {
  low: "Low",
  moderate: "Moderate",
  high: "High",
  severe: "Severe",
  no_travel: "No Travel",
};

export const riskColor: Record<RiskLevel, string> = {
  low: "#168363",
  moderate: "#ca8a13",
  high: "#dc6327",
  severe: "#d52f46",
  no_travel: "#781d4c",
};

export function compactPlace(place: string) {
  return place.split(",")[0];
}

export function dateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function clockTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function shortDateTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remaining = Math.round(minutes % 60);
  return `${hours}h ${String(remaining).padStart(2, "0")}m`;
}

export function highestRiskIndex(route: RoutePlan) {
  return route.checkpoints.reduce(
    (best, point, index) =>
      point.risk.score > route.checkpoints[best].risk.score ? index : best,
    0,
  );
}
