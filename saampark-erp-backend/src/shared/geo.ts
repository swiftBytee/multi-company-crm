const EARTH_RADIUS_M = 6371000;

export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_M * c * 100) / 100;
}

export function calculateRouteDistanceKm(
  pings: Array<{ latitude: number; longitude: number; accuracyMeters?: number | null; isMockLocation?: boolean }>
): number {
  const valid = pings.filter((p) => !p.isMockLocation && (p.accuracyMeters == null || p.accuracyMeters <= 50));
  let totalMeters = 0;
  for (let i = 1; i < valid.length; i++) {
    const seg = haversineDistanceMeters(valid[i - 1].latitude, valid[i - 1].longitude, valid[i].latitude, valid[i].longitude);
    if (seg >= 3 && seg <= 50000) {
      totalMeters += seg;
    }
  }
  return Math.round((totalMeters / 1000) * 100) / 100;
}
