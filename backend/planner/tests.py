import asyncio
from datetime import timedelta
from unittest.mock import AsyncMock, Mock, patch

import httpx

from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .route_shape import checkpoints_for_route, map_geometry
from .hazards import assess_weather, choose_route, summarize_route
from .sources import weather_forecasts
from .trip_builder import (
    _mark_checkpoint_visibility, _prepare_checkpoints, _use_five_mile_grid,
    assemble_plan,
    build_demo_plan,
)


class RiskRulesTests(SimpleTestCase):
    def risk(self, wind=0, rain=0, snow=0, load=0):
        return assess_weather({
            "wind_mph": wind, "rain_in_hr": rain, "snow_in_hr": snow,
        }, load)["level"]

    def test_weather_boundaries_and_load_overrides(self):
        self.assertEqual(self.risk(wind=24.9), "low")
        self.assertEqual(self.risk(wind=25), "moderate")
        self.assertEqual(self.risk(wind=35), "high")
        self.assertEqual(self.risk(wind=35, load=40_001), "severe")
        self.assertEqual(self.risk(wind=45, load=30_000), "severe")
        self.assertEqual(self.risk(wind=45, load=30_001), "no_travel")
        self.assertEqual(self.risk(wind=55), "no_travel")
        self.assertEqual(self.risk(rain=0.5), "severe")
        self.assertEqual(self.risk(rain=1.001), "no_travel")
        self.assertEqual(self.risk(snow=2), "severe")
        self.assertEqual(self.risk(snow=3.001), "no_travel")

    def test_ranking_excludes_no_travel_and_prioritizes_severe_miles(self):
        def route(route_id, severe, high, average, seconds, blocked=False):
            return {
                "id": route_id, "summary": {
                    "no_travel": blocked,
                    "_ranking": (severe, high, average, seconds),
                    "severe_miles": severe, "high_miles": high,
                    "duration_minutes": seconds // 60,
                },
            }
        routes = [
            route("short", 8, 0, 0.2, 200),
            route("safe", 0, 20, 0.8, 600),
            route("blocked", 0, 0, 0, 100, True),
        ]
        self.assertEqual(choose_route(routes)[0], "safe")

    def test_no_travel_routes_never_receive_a_recommendation(self):
        routes = [{"id": "closed", "summary": {"no_travel": True}}]
        chosen, reason = choose_route(routes)
        self.assertIsNone(chosen)
        self.assertIn("No Travel", reason)

    def test_interval_uses_more_hazardous_endpoint(self):
        points = [
            {"mile": 0, "risk": {"level": "low"}},
            {"mile": 10, "risk": {"level": "high"}},
            {"mile": 20, "risk": {"level": "low"}},
        ]
        self.assertEqual(summarize_route(points, 1200)["high_miles"], 20)


class TripApiTests(SimpleTestCase):
    def test_checkpoint_spacing_does_not_change_scored_risk(self):
        departure = timezone.now() + timedelta(hours=2)
        plans = [build_demo_plan(departure, 30_001, spacing) for spacing in (10, 25, 50)]
        reference = plans[0]
        for plan in plans[1:]:
            self.assertEqual(plan["recommended_route_id"], reference["recommended_route_id"])
            self.assertEqual(plan["heatmap"], reference["heatmap"])
            for actual, expected in zip(plan["routes"], reference["routes"]):
                self.assertEqual(actual["summary"], expected["summary"])
                self.assertEqual(actual["risk_segments"], expected["risk_segments"])
        for spacing, plan in zip((10, 25, 50), plans):
            regular = [
                point["mile"] for point in plan["routes"][0]["checkpoints"]
                if point["display_kind"] == "regular"
            ]
            self.assertEqual(regular[1], spacing)

    def test_extra_risk_point_survives_between_regular_checkpoints(self):
        points = [
            {"mile": mile, "risk": {"score": 1 if mile == 25 else 0}}
            for mile in (0, 10, 20, 25, 30, 50)
        ]
        _mark_checkpoint_visibility(points, {0, 10, 20, 30, 50})
        self.assertEqual(points[3]["display_kind"], "risk_alert")
        self.assertEqual(points[2]["display_kind"], "regular")

    def test_five_mile_hazard_is_scored_at_every_display_spacing(self):
        departure = timezone.now() + timedelta(hours=2)
        results = []
        for spacing in (10, 25, 50):
            route = {
                "id": "route-1", "name": "Test road", "distance_miles": 50,
                "duration_seconds": 3600,
                "geometry": [[-100, 40], [-99, 40]],
            }
            _prepare_checkpoints(route, departure, spacing)

            def weather_for(_route, point, _moment):
                return {
                    "wind_mph": 55 if point["mile"] == 5 else 10,
                    "rain_in_hr": 0, "snow_in_hr": 0,
                }

            plan = assemble_plan(
                [route], {"label": "A", "lon": -100, "lat": 40},
                {"label": "B", "lon": -99, "lat": 40}, departure,
                28_000, spacing, weather_for, "demo",
            )
            scored = plan["routes"][0]
            self.assertEqual(scored["checkpoints"][1]["mile"], 5)
            self.assertEqual(scored["checkpoints"][1]["display_kind"], "risk_alert")
            self.assertEqual(scored["summary"]["miles_by_risk"]["no_travel"], 10)
            self.assertIsNone(plan["recommended_route_id"])
            results.append((scored["summary"], scored["risk_segments"]))
        self.assertEqual(results[0], results[1])
        self.assertEqual(results[1], results[2])

    def test_long_trip_uses_a_smaller_provider_budget(self):
        short_routes = [{"distance_miles": 600}] * 3
        long_routes = [{"distance_miles": 900}] * 3
        self.assertTrue(_use_five_mile_grid(short_routes))
        self.assertFalse(_use_five_mile_grid(long_routes))

        route = {
            "geometry": [[-100, 40], [-99, 40]],
            "distance_miles": 50, "duration_seconds": 3600,
        }
        _prepare_checkpoints(route, timezone.now(), 50, dense=False)
        self.assertEqual(
            [point["mile"] for point in route["checkpoints"]],
            [0, 10, 20, 25, 30, 40, 50],
        )

    def test_forecast_retries_a_rate_limited_batch(self):
        attempts = 0

        def reply(_request):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return httpx.Response(429, json={"reason": "Rate limited"})
            return httpx.Response(200, json={
                "hourly": {
                    "time": [0], "wind_speed_10m": [12],
                    "rain": [0], "showers": [0], "snowfall": [0],
                },
            })

        async def fetch():
            async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as client:
                point = {"lat": 39.1, "lon": -94.6}
                start = timezone.now()
                first = await weather_forecasts(
                    client, [point], start, start + timedelta(hours=2),
                )
                cached = await weather_forecasts(
                    client, [point], start, start + timedelta(hours=2),
                )
                self.assertEqual(first, cached)
                return first

        with patch("planner.sources.asyncio.sleep", new_callable=AsyncMock) as pause:
            result = asyncio.run(fetch())
        self.assertEqual(attempts, 2)
        pause.assert_awaited_once_with(2)
        self.assertIn((39.1, -94.6), result)

    def test_place_suggestions_only_show_distinct_us_towns(self):
        response = Mock()
        response.json.return_value = {"features": [
            {"properties": {"name": "Austin", "state": "Texas", "countrycode": "US", "osm_value": "city"}},
            {"properties": {"name": "Austin", "state": "Texas", "countrycode": "US", "osm_value": "city"}},
            {"properties": {"name": "Austin", "state": "Ontario", "countrycode": "CA", "osm_value": "town"}},
            {"properties": {"name": "Austin Airport", "state": "Texas", "countrycode": "US", "osm_value": "aerodrome"}},
        ]}
        with patch("planner.http.httpx.Client") as client:
            client.return_value.__enter__.return_value.get.return_value = response
            result = APIClient().get("/api/places?q=Aus")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data["places"], ["Austin, Texas"])

    def test_sample_trip_response_and_invalid_departure(self):
        client = APIClient()
        payload = {
            "origin": "Kansas City, MO", "destination": "Denver, CO",
            "departure_at": (timezone.now() + timedelta(hours=2)).isoformat(),
            "load_lbs": 28_000, "checkpoint_miles": 25, "mode": "demo",
        }
        response = client.post("/api/plan", payload, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["routes"]), 3)
        self.assertEqual(len(response.data["heatmap"]["frames"]), 49)
        self.assertTrue(response.data["recommended_route_id"])
        for route in response.data["routes"]:
            segments = route["risk_segments"]
            self.assertEqual(len(segments), len(route["checkpoints"]) - 1)
            self.assertEqual(segments[0]["geometry"][0], route["geometry"][0])
            self.assertEqual(segments[-1]["geometry"][-1], route["geometry"][-1])
            self.assertAlmostEqual(
                sum(segment["end_mile"] - segment["start_mile"] for segment in segments),
                route["distance_miles"], places=1,
            )
            for level, miles in route["summary"]["miles_by_risk"].items():
                mapped = sum(segment["end_mile"] - segment["start_mile"]
                             for segment in segments if segment["level"] == level)
                self.assertAlmostEqual(mapped, miles, places=1)
            for earlier, later in zip(segments, segments[1:]):
                self.assertEqual(earlier["geometry"][-1], later["geometry"][0])
        payload["departure_at"] = (timezone.now() - timedelta(hours=2)).isoformat()
        self.assertEqual(client.post("/api/plan", payload, format="json").status_code, 400)

    def test_checkpoint_spacing_includes_origin_and_destination(self):
        points = checkpoints_for_route(
            [[-94.6, 39.1], [-104.9, 39.7]], 600, 36_000,
            timezone.now(), 25,
        )
        self.assertEqual(points[0]["mile"], 0)
        self.assertEqual(points[-1]["mile"], 600)
        self.assertEqual(len(points), 25)

    def test_map_geometry_keeps_endpoints_and_visible_turns(self):
        path = [[-95.0 + step * 0.001, 39.0] for step in range(100)]
        path += [[-94.901, 39.001], [-94.900, 39.002]]
        reduced = map_geometry(path, tolerance_meters=80)
        self.assertEqual(reduced[0], path[0])
        self.assertEqual(reduced[-1], path[-1])
        self.assertLess(len(reduced), len(path) // 4)

    def test_plan_rejects_duplicate_locations_and_oversized_load(self):
        client = APIClient()
        payload = {
            "origin": "Kansas City, MO", "destination": " kansas city, mo ",
            "departure_at": (timezone.now() + timedelta(hours=2)).isoformat(),
            "load_lbs": 28_000, "checkpoint_miles": 25, "mode": "live",
        }
        self.assertEqual(client.post("/api/plan", payload, format="json").status_code, 400)
        payload["destination"] = "Denver, CO"
        payload["load_lbs"] = 80_001
        self.assertEqual(client.post("/api/plan", payload, format="json").status_code, 400)
