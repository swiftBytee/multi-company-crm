"use client";

import * as React from "react";

interface RoutePoint {
  lat: number;
  lng: number;
  time: string;
  isMock?: boolean;
}

interface VisitStop {
  lat: number;
  lng: number;
  label: string;
  outcome?: string | null;
}

export function LeafletRouteMap({
  points,
  visits = [],
}: {
  points: RoutePoint[];
  visits?: VisitStop[];
}) {
  const cleanPoints = points.filter((p) => !p.isMock && Number.isFinite(p.lat) && Number.isFinite(p.lng));

  const srcDoc = React.useMemo(() => {
    const payload = JSON.stringify({ cleanPoints, visits });
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; font-family: sans-serif; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  const data = ${payload};
  const fallback = [22.5726, 88.3639];
  const center = data.cleanPoints.length
    ? [data.cleanPoints[0].lat, data.cleanPoints[0].lng]
    : data.visits.length
      ? [data.visits[0].lat, data.visits[0].lng]
      : fallback;

  const map = L.map('map').setView(center, 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  const bounds = [];
  if (data.cleanPoints.length > 0) {
    const latlngs = data.cleanPoints.map((p) => [p.lat, p.lng]);
    latlngs.forEach((ll) => bounds.push(ll));
    L.polyline(latlngs, { color: '#2563eb', weight: 4, opacity: 0.9 }).addTo(map);

    const start = data.cleanPoints[0];
    L.circleMarker([start.lat, start.lng], { radius: 8, color: '#047857', fillColor: '#10b981', fillOpacity: 1 })
      .bindPopup('<b>Shift Start</b><br/>' + start.time).addTo(map);

    if (data.cleanPoints.length > 1) {
      const end = data.cleanPoints[data.cleanPoints.length - 1];
      L.circleMarker([end.lat, end.lng], { radius: 8, color: '#be123c', fillColor: '#f43f5e', fillOpacity: 1 })
        .bindPopup('<b>Latest / End Ping</b><br/>' + end.time).addTo(map);
    }
  }

  data.visits.forEach((v) => {
    bounds.push([v.lat, v.lng]);
    L.circleMarker([v.lat, v.lng], { radius: 7, color: '#6d28d9', fillColor: '#8b5cf6', fillOpacity: 0.95 })
      .bindPopup('<b>' + v.label + '</b>' + (v.outcome ? '<br/>Outcome: ' + v.outcome : '')).addTo(map);
  });

  if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [30, 30] });
  }
</script>
</body>
</html>`;
  }, [cleanPoints, visits]);

  if (cleanPoints.length === 0 && visits.length === 0) {
    return (
      <div className="h-56 border border-dashed border-border rounded-sm bg-muted/30 flex items-center justify-center text-xs text-muted-foreground">
        No clean GPS coordinates logged for this shift yet.
      </div>
    );
  }

  return (
    <div className="border border-border rounded-sm overflow-hidden bg-muted/20">
      <iframe
        title="Field Route Map"
        srcDoc={srcDoc}
        className="w-full h-72 border-0"
        sandbox="allow-scripts allow-same-origin"
      />
    </div>
  );
}
