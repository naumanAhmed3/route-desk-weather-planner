from django.urls import path

from planner.http import places_view, plan_view, status_view

urlpatterns = [
    path("api/status", status_view),
    path("api/plan", plan_view),
    path("api/places", places_view),
]

