"""Route geometry for weather sampling and lightweight map display."""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from datetime import datetime, timedelta
from math import asin, cos, radians, sin, sqrt

METERS_PER_MILE = 1609.344


def haversine_meters(start: list[float], end: list[float]) -> float:
    lon1, lat1 = map(radians, start)
    lon2, lat2 = map(radians, end)
    delta_lat = lat2 - lat1
    delta_lon = lon2 - lon1
    value = sin(delta_lat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ** 2
    return 2 * 6_371_000 * asin(sqrt(value))


def map_geometry(coordinates: list[list[float]], tolerance_meters: float = 90) -> list[list[float]]:
    """Keep visible bends while removing detail smaller than a map pixel at trip scale."""
    if len(coordinates) <= 2:
        return coordinates
    latitude = (coordinates[0][1] + coordinates[-1][1]) / 2
    lon_scale = cos(radians(latitude)) * 111_320
    projected = [(lon * lon_scale, lat * 111_320) for lon, lat in coordinates]
    keep = {0, len(coordinates) - 1}
    segments = [(0, len(coordinates) - 1)]
    tolerance_squared = tolerance_meters * tolerance_meters

    while segments:
        first, last = segments.pop()
        start_x, start_y = projected[first]
        end_x, end_y = projected[last]
        dx, dy = end_x - start_x, end_y - start_y
        length_squared = dx * dx + dy * dy
        farthest_index, farthest_distance = -1, tolerance_squared
        for index in range(first + 1, last):
            x, y = projected[index]
            along = 0.0
            if length_squared:
                projection = ((x - start_x) * dx + (y - start_y) * dy) / length_squared
                along = max(0.0, min(1.0, projection))
            error_x = x - (start_x + along * dx)
            error_y = y - (start_y + along * dy)
            distance_squared = error_x * error_x + error_y * error_y
            if distance_squared > farthest_distance:
                farthest_index, farthest_distance = index, distance_squared
        if farthest_index >= 0:
            keep.add(farthest_index)
            segments.append((first, farthest_index))
            segments.append((farthest_index, last))
    return [coordinates[index] for index in sorted(keep)]


def checkpoints_for_route(
    geometry: list[list[float]], distance_miles: float, duration_seconds: int,
    departure: datetime, spacing_miles: int,
) -> list[dict]:
    if len(geometry) < 2 or distance_miles <= 0:
        raise ValueError("Route has no usable geometry")
    cumulative = [0.0]
    for start, end in zip(geometry, geometry[1:]):
        cumulative.append(cumulative[-1] + haversine_meters(start, end))
    if cumulative[-1] <= 0:
        raise ValueError("Route has no distance")

    target_miles = [float(mile) for mile in range(0, int(distance_miles), spacing_miles)]
    if not target_miles or target_miles[-1] != distance_miles:
        target_miles.append(distance_miles)
    if len(target_miles) > 350:
        raise ValueError("Route is too long for the selected checkpoint spacing")

    points = []
    segment = 1
    for mile in target_miles:
        fraction = mile / distance_miles
        target = fraction * cumulative[-1]
        while segment < len(cumulative) - 1 and cumulative[segment] < target:
            segment += 1
        start_distance, end_distance = cumulative[segment - 1], cumulative[segment]
        blend = (target - start_distance) / (end_distance - start_distance) if end_distance > start_distance else 0
        start, end = geometry[segment - 1], geometry[segment]
        longitude = start[0] + blend * (end[0] - start[0])
        latitude = start[1] + blend * (end[1] - start[1])
        eta = departure + timedelta(seconds=duration_seconds * fraction)
        points.append({
            "mile": round(mile, 1),
            "lon": round(longitude, 5),
            "lat": round(latitude, 5),
            "eta": eta.isoformat(),
        })
    return points


def analysis_checkpoints_for_route(
    geometry: list[list[float]], distance_miles: float, duration_seconds: int,
    departure: datetime, dense: bool = True,
) -> list[dict]:
    """Keep risk scoring independent of the selected display spacing."""
    if dense:
        return checkpoints_for_route(
            geometry, distance_miles, duration_seconds, departure, 5,
        )
    points = {}
    for spacing in (10, 25):
        for point in checkpoints_for_route(
            geometry, distance_miles, duration_seconds, departure, spacing,
        ):
            points[point["mile"]] = point
    return [points[mile] for mile in sorted(points)]


def risk_segments_for_route(
    geometry: list[list[float]], checkpoints: list[dict], distance_miles: float,
) -> list[dict]:
    """Split the road line at the same mile marks used to score each interval."""
    if len(geometry) < 2 or len(checkpoints) < 2:
        return []

    from .hazards import RISK_ORDER

    cumulative = [0.0]
    for start, end in zip(geometry, geometry[1:]):
        cumulative.append(cumulative[-1] + haversine_meters(start, end))
    full_length = cumulative[-1]
    if full_length <= 0 or distance_miles <= 0:
        return []

    def point_at(position: float) -> list[float]:
        index = min(len(cumulative) - 1, bisect_left(cumulative, position, lo=1))
        span = cumulative[index] - cumulative[index - 1]
        blend = (position - cumulative[index - 1]) / span if span else 0
        a, b = geometry[index - 1], geometry[index]
        return [a[0] + blend * (b[0] - a[0]), a[1] + blend * (b[1] - a[1])]

    segments = []
    for start, end in zip(checkpoints, checkpoints[1:]):
        first = start["mile"] / distance_miles * full_length
        last = end["mile"] / distance_miles * full_length
        middle = geometry[bisect_right(cumulative, first):bisect_left(cumulative, last)]
        line = [point_at(first), *middle, point_at(last)]
        level = max((start["risk"]["level"], end["risk"]["level"]), key=RISK_ORDER.get)
        segments.append({
            "start_mile": start["mile"],
            "end_mile": end["mile"],
            "level": level,
            "geometry": map_geometry(line),
        })
    return segments
