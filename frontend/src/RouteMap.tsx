import { useEffect, useRef, useState } from "react";
import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
} from "maplibre-gl";
import type { PlanResponse } from "./domain";
import { riskColor } from "./presentation";
import "maplibre-gl/dist/maplibre-gl.css";

const empty = { type: "FeatureCollection" as const, features: [] };
const basemap = "https://tiles.openfreemap.org/styles/positron";

interface RouteMapProps {
  plan: PlanResponse | null;
  selectedRouteId: string | null;
  selectedCheckpointIndex: number | null;
  view: "route" | "forecast";
  forecastHour: number;
  recenterToken: number;
  sheetLevel: "compact" | "half" | "expanded";
  active: boolean;
  onSelectRoute: (id: string) => void;
  onSelectCheckpoint: (index: number) => void;
}

export default function RouteMap({
  plan,
  selectedRouteId,
  selectedCheckpointIndex,
  view,
  forecastHour,
  recenterToken,
  sheetLevel,
  active,
  onSelectRoute,
  onSelectCheckpoint,
}: RouteMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const callbacks = useRef({ onSelectRoute, onSelectCheckpoint });
  const current = useRef({ plan, selectedRouteId });
  const lastFittedPlan = useRef<PlanResponse | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    callbacks.current = { onSelectRoute, onSelectCheckpoint };
  }, [onSelectRoute, onSelectCheckpoint]);
  useEffect(() => {
    current.current = { plan, selectedRouteId };
  }, [plan, selectedRouteId]);

  useEffect(() => {
    if (!container.current) return;
    const instance = new maplibregl.Map({
      container: container.current,
      style: basemap,
      center: [-98.5, 39.5],
      zoom: 3.7,
      minZoom: 2.5,
      maxZoom: 15,
      attributionControl: false,
    });
    map.current = instance;
    instance.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    instance.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    instance.on("error", (event) => {
      if (
        !instance.getStyle()?.layers?.length &&
        event.error?.message?.match(/style|stylesheet/i)
      )
        setFailed(true);
    });
    instance.on("load", () => {
      setFailed(false);
      instance.addSource("alternatives", { type: "geojson", data: empty });
      instance.addLayer({
        id: "alternate-halo",
        type: "line",
        source: "alternatives",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#fff", "line-width": 7, "line-opacity": 0.9 },
      });
      instance.addLayer({
        id: "alternate-lines",
        type: "line",
        source: "alternatives",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 3.5,
          "line-opacity": 0.78,
        },
      });
      instance.addLayer({
        id: "alternate-blocked-stitch",
        type: "line",
        source: "alternatives",
        filter: ["==", ["get", "level"], "no_travel"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#fff",
          "line-width": 1,
          "line-opacity": 0.8,
          "line-dasharray": [1, 2],
        },
      });
      instance.addLayer({
        id: "alternate-hit",
        type: "line",
        source: "alternatives",
        paint: { "line-color": "#000", "line-opacity": 0, "line-width": 22 },
      });

      instance.addSource("selected-line", { type: "geojson", data: empty });
      instance.addLayer({
        id: "selected-halo",
        type: "line",
        source: "selected-line",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#fff", "line-width": 12 },
      });
      instance.addLayer({
        id: "forecast-route",
        type: "line",
        source: "selected-line",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: "none",
        },
        paint: { "line-color": "#245bdf", "line-width": 6 },
      });
      instance.addLayer({
        id: "selected-hit",
        type: "line",
        source: "selected-line",
        paint: { "line-color": "#000", "line-opacity": 0, "line-width": 22 },
      });

      instance.addSource("risk-segments", { type: "geojson", data: empty });
      instance.addLayer({
        id: "risk-lines",
        type: "line",
        source: "risk-segments",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 6 },
      });
      instance.addLayer({
        id: "blocked-stitch",
        type: "line",
        source: "risk-segments",
        filter: ["==", ["get", "level"], "no_travel"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#fff",
          "line-width": 1.5,
          "line-dasharray": [1, 2],
        },
      });

      instance.addSource("corridor", { type: "geojson", data: empty });
      instance.addLayer(
        {
          id: "corridor-heat",
          type: "heatmap",
          source: "corridor",
          layout: { visibility: "none" },
          paint: {
            "heatmap-weight": [
              "interpolate",
              ["linear"],
              ["get", "score"],
              0,
              0,
              1,
              0.22,
              2,
              0.5,
              3,
              0.8,
              4,
              1,
            ],
            "heatmap-intensity": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              0.65,
              9,
              1.4,
            ],
            "heatmap-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              3,
              24,
              9,
              42,
            ],
            "heatmap-opacity": 0.7,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0,
              "rgba(22,131,99,0)",
              0.2,
              "rgba(22,131,99,.35)",
              0.42,
              "rgba(202,138,19,.55)",
              0.65,
              "rgba(220,99,39,.70)",
              0.82,
              "rgba(213,47,70,.78)",
              1,
              "rgba(120,29,76,.86)",
            ],
          },
        },
        "alternate-halo",
      );

      instance.addSource("checkpoints", { type: "geojson", data: empty });
      instance.addLayer({
        id: "checkpoint-points",
        type: "circle",
        source: "checkpoints",
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": [
            "case",
            ["==", ["get", "active"], 1],
            8,
            ["interpolate", ["linear"], ["zoom"], 3, 2.5, 7, 5],
          ],
          "circle-stroke-color": "#fff",
          "circle-stroke-width": ["case", ["==", ["get", "active"], 1], 3, 1.5],
          "circle-opacity": ["case", ["==", ["get", "level"], "low"], 0.7, 1],
        },
      });
      instance.addLayer({
        id: "checkpoint-hit",
        type: "circle",
        source: "checkpoints",
        paint: {
          "circle-color": "#000",
          "circle-opacity": 0,
          "circle-radius": 14,
        },
      });

      instance.on("mouseenter", "alternate-hit", () => {
        instance.getCanvas().style.cursor = "pointer";
      });
      instance.on("mouseleave", "alternate-hit", () => {
        instance.getCanvas().style.cursor = "";
      });
      instance.on("mouseenter", "checkpoint-hit", () => {
        instance.getCanvas().style.cursor = "pointer";
      });
      instance.on("mouseleave", "checkpoint-hit", () => {
        instance.getCanvas().style.cursor = "";
      });
      instance.on("click", "alternate-hit", (event) => {
        const id = event.features?.[0]?.properties?.routeId;
        if (id) callbacks.current.onSelectRoute(String(id));
      });
      instance.on("click", "checkpoint-hit", (event) => {
        const index = Number(event.features?.[0]?.properties?.index);
        if (Number.isInteger(index))
          callbacks.current.onSelectCheckpoint(index);
      });
      instance.on("click", "selected-hit", (event) => {
        if (
          instance.queryRenderedFeatures(event.point, {
            layers: ["checkpoint-hit"],
          }).length
        )
          return;
        const selected = current.current.plan?.routes.find(
          (route) => route.id === current.current.selectedRouteId,
        );
        if (!selected) return;
        const closest = selected.checkpoints.reduce((best, point, index) => {
          const screen = instance.project([point.lon, point.lat]);
          const previous = instance.project([
            selected.checkpoints[best].lon,
            selected.checkpoints[best].lat,
          ]);
          const distance =
            (screen.x - event.point.x) ** 2 + (screen.y - event.point.y) ** 2;
          const previousDistance =
            (previous.x - event.point.x) ** 2 +
            (previous.y - event.point.y) ** 2;
          return distance < previousDistance ? index : best;
        }, 0);
        callbacks.current.onSelectCheckpoint(closest);
      });
      setReady(true);
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      instance.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = [];
    const selected = plan?.routes.find((route) => route.id === selectedRouteId);
    const others =
      plan?.routes.filter((route) => route.id !== selectedRouteId) ?? [];
    (instance.getSource("alternatives") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: others.flatMap((route) =>
        route.risk_segments.map((segment) => ({
          type: "Feature" as const,
          properties: {
            routeId: route.id,
            level: segment.level,
            color: riskColor[segment.level],
          },
          geometry: {
            type: "LineString" as const,
            coordinates: segment.geometry,
          },
        })),
      ),
    });
    (instance.getSource("selected-line") as GeoJSONSource).setData(
      selected
        ? {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: selected.geometry,
                },
              },
            ],
          }
        : empty,
    );
    (instance.getSource("risk-segments") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: (selected?.risk_segments ?? []).map((segment) => ({
        type: "Feature" as const,
        properties: { level: segment.level, color: riskColor[segment.level] },
        geometry: {
          type: "LineString" as const,
          coordinates: segment.geometry,
        },
      })),
    });
    (instance.getSource("checkpoints") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: (selected?.checkpoints ?? []).flatMap((point, index) =>
        point.display_kind === "analysis" && index !== selectedCheckpointIndex
          ? []
          : [
              {
                type: "Feature" as const,
                properties: {
                  index,
                  level: point.risk.level,
                  color: riskColor[point.risk.level],
                  active: index === selectedCheckpointIndex ? 1 : 0,
                },
                geometry: {
                  type: "Point" as const,
                  coordinates: [point.lon, point.lat],
                },
              },
            ],
      ),
    });
    if (plan) {
      for (const [kind, place] of [
        ["A", plan.origin],
        ["B", plan.destination],
      ] as const) {
        const element = document.createElement("div");
        element.className = `map-endpoint endpoint-${kind.toLowerCase()}`;
        element.textContent = kind;
        element.setAttribute(
          "aria-label",
          `${kind === "A" ? "Origin" : "Destination"}: ${place.label}`,
        );
        markers.current.push(
          new maplibregl.Marker({ element })
            .setLngLat([place.lon, place.lat])
            .addTo(instance),
        );
      }
    }
  }, [plan, selectedRouteId, selectedCheckpointIndex, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const forecast = view === "forecast";
    for (const id of [
      "alternate-blocked-stitch",
      "risk-lines",
      "blocked-stitch",
      "checkpoint-points",
      "checkpoint-hit",
    ])
      instance.setLayoutProperty(
        id,
        "visibility",
        forecast ? "none" : "visible",
      );
    instance.setLayoutProperty(
      "forecast-route",
      "visibility",
      forecast ? "visible" : "none",
    );
    instance.setPaintProperty(
      "alternate-lines",
      "line-color",
      forecast ? "#6a7891" : ["get", "color"],
    );
    instance.setPaintProperty(
      "alternate-lines",
      "line-dasharray",
      forecast ? [2, 1.5] : [1, 0],
    );
    instance.setLayoutProperty(
      "corridor-heat",
      "visibility",
      forecast ? "visible" : "none",
    );
  }, [view, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    const frame = plan?.heatmap.frames.find(
      (item) => item.hour === forecastHour,
    );
    const frameId = window.requestAnimationFrame(() => {
      (instance.getSource("corridor") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: (frame?.points ?? []).map(([lon, lat, score]) => ({
          type: "Feature" as const,
          properties: { score },
          geometry: { type: "Point" as const, coordinates: [lon, lat] },
        })),
      });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [plan, forecastHour, ready]);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready || !plan || !active) return;
    const frame = window.requestAnimationFrame(() => {
      instance.resize();
      const newPlan = lastFittedPlan.current !== plan;
      const route = plan.routes.find((item) => item.id === selectedRouteId);
      const lines = newPlan ? plan.routes : route ? [route] : plan.routes;
      lastFittedPlan.current = plan;
      const bounds = new maplibregl.LngLatBounds();
      lines.forEach((item) =>
        item.geometry.forEach(([lon, lat]) => bounds.extend([lon, lat])),
      );
      if (bounds.isEmpty()) return;
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      instance.fitBounds(bounds, {
        padding: mobile
          ? {
              top: 135,
              right: 24,
              bottom: sheetLevel === "compact" ? 215 : 400,
              left: 24,
            }
          : { top: 80, right: 70, bottom: 80, left: 70 },
        duration: 450,
        maxZoom: 8,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [plan, selectedRouteId, recenterToken, ready, active]);

  useEffect(() => {
    const instance = map.current;
    const point = plan?.routes.find((route) => route.id === selectedRouteId)
      ?.checkpoints[selectedCheckpointIndex ?? -1];
    if (!instance || !ready || !point) return;
    instance.easeTo({
      center: [point.lon, point.lat],
      zoom: Math.max(7, instance.getZoom()),
      offset: [0, window.matchMedia("(max-width: 767px)").matches ? -190 : 0],
      duration: 350,
    });
  }, [plan, selectedRouteId, selectedCheckpointIndex, ready]);

  return (
    <div className="map-shell">
      <div
        ref={container}
        className="map-canvas"
        aria-label="Map of truck route options and weather risks"
        role="img"
      />
      {failed && (
        <div className="map-failure" role="status">
          Map tiles are unavailable. Route summaries and checkpoints remain
          available.
        </div>
      )}
    </div>
  );
}
