const EARTH_RADIUS_KM = 6371.0088

const toRadians = (degrees: number) => degrees * Math.PI / 180

/** Jarak lingkaran besar (haversine) antara dua titik, dalam kilometer. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = toRadians(lat2 - lat1)
  const dLon = toRadians(lon2 - lon1)
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h))
}

/** Arah awal dari titik pertama menuju titik kedua, 0-359 derajat dari utara. */
export function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number) {
  const y = Math.sin(toRadians(lon2 - lon1)) * Math.cos(toRadians(lat2))
  const x = Math.cos(toRadians(lat1)) * Math.sin(toRadians(lat2))
    - Math.sin(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.cos(toRadians(lon2 - lon1))
  return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) % 360
}

const COMPASS = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut']

export function compassLabel(bearing: number) {
  return COMPASS[Math.round(bearing / 45) % 8]
}
