import type { PlanRequest, PlanResponse } from "./domain";

const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

async function readJson(response: Response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      body.error ??
      body.detail ??
      Object.entries(body)
        .flatMap(([field, messages]) => {
          if (!Array.isArray(messages)) return [];
          const title =
            field === "non_field_errors" ? "Trip" : field.replaceAll("_", " ");
          return messages.map((message) => `${title}: ${String(message)}`);
        })
        .join(" ");
    throw new Error(
      typeof detail === "string" && detail
        ? detail
        : "The planner could not complete this request. Please try again.",
    );
  }
  return body;
}

export async function getStatus(
  signal?: AbortSignal,
): Promise<{ live_enabled: boolean; sample_trip: string }> {
  const response = await fetch(`${base}/api/status`, { signal });
  return readJson(response);
}

export async function createPlan(
  payload: PlanRequest,
  signal?: AbortSignal,
): Promise<PlanResponse> {
  const response = await fetch(`${base}/api/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  return readJson(response);
}

export async function suggestPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const response = await fetch(
    `${base}/api/places?q=${encodeURIComponent(query)}`,
    { signal },
  );
  const data = await readJson(response);
  return Array.isArray(data.places) ? data.places : [];
}
