import asyncio
from datetime import timedelta

import httpx
from django.core.cache import cache

from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .sources import ProviderError
from .trip_builder import build_demo_plan, build_live_plan


@api_view(["GET"])
def places_view(request):
    query = request.query_params.get("q", "").strip()
    if len(query) < 3 or len(query) > 80:
        return Response({"places": []})
    cache_key = f"places:{query.casefold()}"
    found = cache.get(cache_key)
    if found is None:
        try:
            with httpx.Client(timeout=8, headers={"User-Agent": "RouteDeskAssessment/1.0 (https://github.com/naumanAhmed3/route-desk-weather-planner)"}) as client:
                result = client.get("https://photon.komoot.io/api/", params={
                    "q": query, "limit": 30, "lang": "en", "lat": 39, "lon": -98, "zoom": 4,
                })
                result.raise_for_status()
                features = result.json().get("features", [])
        except (httpx.HTTPError, ValueError, AttributeError):
            return Response({"places": [], "error": "Place suggestions are temporarily unavailable."}, status=status.HTTP_502_BAD_GATEWAY)
        found = []
        seen = set()
        for feature in features:
            details = feature.get("properties") or {}
            if details.get("countrycode", "").upper() != "US":
                continue
            if details.get("osm_value") not in {"city", "town", "village", "hamlet", "municipality"}:
                continue
            name, state_name = details.get("name"), details.get("state")
            if not name or not state_name:
                continue
            label = f"{name}, {state_name}"
            if label.casefold() not in seen:
                found.append(label)
                seen.add(label.casefold())
            if len(found) == 7:
                break
        cache.set(cache_key, found, 300)
    response = Response({"places": found})
    response["Cache-Control"] = "private, max-age=60"
    return response


class PlanInputSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=200)
    destination = serializers.CharField(max_length=200)
    departure_at = serializers.DateTimeField()
    load_lbs = serializers.IntegerField(min_value=0, max_value=80_000)
    checkpoint_miles = serializers.ChoiceField(choices=(10, 25, 50))
    mode = serializers.ChoiceField(choices=("live", "demo"), default="live")

    def validate_departure_at(self, value):
        if timezone.is_naive(value):
            raise serializers.ValidationError("Include a time zone offset in the departure time.")
        now = timezone.now()
        if value < now - timedelta(minutes=15):
            raise serializers.ValidationError("Choose a future departure time.")
        if value > now + timedelta(days=13):
            raise serializers.ValidationError("Choose a departure within the forecast window.")
        return value

    def validate(self, attrs):
        if attrs["mode"] == "live" and attrs["origin"].strip().casefold() == attrs["destination"].strip().casefold():
            raise serializers.ValidationError("Origin and destination must be different.")
        return attrs


@api_view(["GET"])
def status_view(_request):
    response = Response({"live_enabled": True, "sample_trip": "Kansas City, MO → Denver, CO"})
    response["Cache-Control"] = "no-store"
    return response


@api_view(["POST"])
def plan_view(request):
    serializer = PlanInputSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    try:
        if data["mode"] == "demo":
            result = build_demo_plan(data["departure_at"], data["load_lbs"], data["checkpoint_miles"])
        else:
            result = asyncio.run(build_live_plan(
                data["origin"], data["destination"], data["departure_at"],
                data["load_lbs"], data["checkpoint_miles"],
            ))
    except ProviderError as error:
        return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
    except ValueError as error:
        return Response({"error": str(error)}, status=status.HTTP_400_BAD_REQUEST)
    response = Response(result)
    response["Cache-Control"] = "no-store"
    return response
