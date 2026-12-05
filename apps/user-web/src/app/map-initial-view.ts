/**
 * Vista inicial del mapa del pasajero.
 *
 * El mapa no parte de un municipio fijo: abre sobre la zona donde hay rutas trazadas
 * (los trazados y las paradas registradas). Si las rutas están en municipios distintos,
 * el encuadre los incluye a todos. Si el pasajero comparte su ubicación y está dentro
 * de esa zona (o cerca), el mapa se centra en él; si está lejos, se muestra la zona de las
 * rutas, porque centrarlo en un lugar sin rutas no le sirve.
 */

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface MapArea {
  south: number;
  west: number;
  north: number;
  east: number;
}

export type InitialMapView =
  | { kind: 'user'; center: MapPoint; zoom: number }
  | { kind: 'area'; area: MapArea }
  | { kind: 'fallback'; center: MapPoint; zoom: number };

/** Centro de respaldo cuando aún no hay rutas ni paradas registradas: Calima El Darién (piloto). */
export const FALLBACK_CENTER: MapPoint = { lat: 3.9317, lng: -76.4847 };
export const FALLBACK_ZOOM = 14;
export const USER_ZOOM = 15;
/** Distancia máxima, fuera de la zona de rutas, a la que se considera que el pasajero está "cerca". */
export const NEAR_MARGIN_KM = 5;

const KM_PER_DEGREE_LAT = 111.32;

function isValidPoint(point: MapPoint): boolean {
  return Number.isFinite(point.lat) && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180
    && !(point.lat === 0 && point.lng === 0);
}

/** Rectángulo que contiene todos los puntos válidos, o null si no hay ninguno. */
export function areaOf(points: readonly MapPoint[]): MapArea | null {
  let area: MapArea | null = null;
  for (const point of points) {
    if (!isValidPoint(point)) {
      continue;
    }
    if (!area) {
      area = { south: point.lat, west: point.lng, north: point.lat, east: point.lng };
      continue;
    }
    area.south = Math.min(area.south, point.lat);
    area.north = Math.max(area.north, point.lat);
    area.west = Math.min(area.west, point.lng);
    area.east = Math.max(area.east, point.lng);
  }
  return area;
}

/** Indica si el punto está dentro del rectángulo ampliado en marginKm por cada lado. */
export function isNearArea(point: MapPoint, area: MapArea, marginKm = NEAR_MARGIN_KM): boolean {
  const latMargin = marginKm / KM_PER_DEGREE_LAT;
  const midLat = ((area.south + area.north) / 2) * (Math.PI / 180);
  const lngMargin = marginKm / (KM_PER_DEGREE_LAT * Math.max(Math.cos(midLat), 0.01));
  return point.lat >= area.south - latMargin && point.lat <= area.north + latMargin
    && point.lng >= area.west - lngMargin && point.lng <= area.east + lngMargin;
}

export function chooseInitialView(routePoints: readonly MapPoint[], user: MapPoint | null): InitialMapView {
  const area = areaOf(routePoints);

  if (!area) {
    return user && isValidPoint(user)
      ? { kind: 'user', center: user, zoom: USER_ZOOM }
      : { kind: 'fallback', center: FALLBACK_CENTER, zoom: FALLBACK_ZOOM };
  }

  if (user && isValidPoint(user) && isNearArea(user, area)) {
    return { kind: 'user', center: user, zoom: USER_ZOOM };
  }

  return { kind: 'area', area };
}
