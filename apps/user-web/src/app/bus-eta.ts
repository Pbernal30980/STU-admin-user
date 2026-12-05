/**
 * COPIA de functions/src/eta.ts (mismo algoritmo que la Cloud Function calcularETA).
 * La web la usa como respaldo cuando no existe ETA_Vehiculos/{bus}: por ejemplo, mientras
 * el proyecto no tenga el plan Blaze y la función no esté desplegada.
 * Si se modifica el algoritmo, actualizar ambos archivos.
 */
/**
 * Cálculo del ETA (tiempo estimado de llegada) de un bus a las paradas de su ruta.
 *
 * Funciones puras, sin dependencias de Firebase, para poder probarlas de forma aislada.
 * El método es el mismo que usaba la web del pasajero:
 *  1. Parada más cercana al bus.
 *  2. Sentido de avance según el rumbo (bearing) del bus respecto a las paradas vecinas;
 *     la siguiente parada es la más cercana hasta que el bus la deja atrás.
 *  3. Distancia medida sobre el trazado de la ruta (Camino); si no existe, sobre las paradas.
 *  4. Velocidad efectiva: mezcla de la velocidad reportada y una velocidad urbana de referencia.
 *  5. Tiempo de permanencia fijo por parada.
 */

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface EtaStop extends GeoPoint {
  id: string;
  name: string;
}

export interface EtaBusLocation extends GeoPoint {
  speed: number; // m/s
  bearing: number; // grados
}

export interface EtaParams {
  fallbackSpeedMps: number;
  reliableSpeedMps: number;
  reportedSpeedWeight: number;
  dwellTimePerStopSeconds: number;
}

export const DEFAULT_ETA_PARAMS: EtaParams = {
  fallbackSpeedMps: 5.0, // 18 km/h, tráfico urbano
  reliableSpeedMps: 2.0, // por debajo se usa solo la velocidad de referencia
  reportedSpeedWeight: 0.3,
  dwellTimePerStopSeconds: 30,
};

export interface EtaResult {
  nextStopId: string;
  nextStopName: string;
  nextStopEtaMinutes: number;
  distanceMeters: number;
  speedUsedMps: number;
  movingForward: boolean;
  /** ETA en minutos a cada parada pendiente, en el sentido de avance del bus. */
  stopEtas: Record<string, number>;
}

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (value: number): number => (value * Math.PI) / 180;
const toDegrees = (value: number): number => (value * 180) / Math.PI;

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function normalizeBearing(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return ((value % 360) + 360) % 360;
}

export function bearingBetween(a: GeoPoint, b: GeoPoint): number {
  const phi1 = toRadians(a.lat);
  const phi2 = toRadians(b.lat);
  const lambda = toRadians(b.lng - a.lng);
  const y = Math.sin(lambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda);
  return normalizeBearing(toDegrees(Math.atan2(y, x)));
}

export function bearingDifference(a: number, b: number): number {
  const diff = Math.abs(normalizeBearing(a) - normalizeBearing(b));
  return Math.min(diff, 360 - diff);
}

export function nearestIndex(points: GeoPoint[], target: GeoPoint): number {
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  points.forEach((point, index) => {
    const distance = haversineMeters(point, target);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

export function cumulativeDistances(path: GeoPoint[]): number[] {
  const cumulative: number[] = [];
  path.forEach((point, index) => {
    cumulative.push(index === 0 ? 0 : cumulative[index - 1] + haversineMeters(path[index - 1], point));
  });
  return cumulative;
}

export interface NextStop {
  index: number;
  /** true si el bus recorre las paradas en el orden de la ruta; false si va en sentido inverso. */
  movingForward: boolean;
}

/**
 * Indica si el bus ya dejó atrás `stop` en su camino hacia `target`: proyecta la posición del
 * bus sobre el tramo stop → target y comprueba que cae del lado de `target`.
 */
export function hasPassedStop(location: GeoPoint, stop: GeoPoint, target: GeoPoint): boolean {
  // Aproximación plana, suficiente para la distancia entre dos paradas vecinas.
  const eastScale = Math.cos((stop.lat * Math.PI) / 180);
  const busNorth = location.lat - stop.lat;
  const busEast = (location.lng - stop.lng) * eastScale;
  const targetNorth = target.lat - stop.lat;
  const targetEast = (target.lng - stop.lng) * eastScale;
  return busNorth * targetNorth + busEast * targetEast > 0;
}

/**
 * Siguiente parada del bus y sentido de avance.
 *  1. El sentido se deduce del rumbo (bearing) respecto a las paradas vecinas de la más cercana;
 *     sin rumbo fiable se asume el orden de la ruta.
 *  2. La siguiente parada es la más cercana mientras el bus se acerca a ella, y su vecina en el
 *     sentido de avance solo cuando ya la dejó atrás.
 */
export function resolveNextStop(location: EtaBusLocation, stops: EtaStop[], nearest: number): NextStop {
  if (stops.length <= 1) return {index: nearest, movingForward: true};

  const forward = Math.min(stops.length - 1, nearest + 1);
  const backward = Math.max(0, nearest - 1);
  const bearing = normalizeBearing(location.bearing);
  const hasReliableBearing = Number.isFinite(location.bearing) && bearing > 0;

  let movingForward = true;
  if (hasReliableBearing) {
    if (forward === nearest) {
      // Última parada: avanza si el rumbo coincide con el del tramo por el que se llega a ella.
      movingForward = bearingDifference(bearing, bearingBetween(stops[backward], stops[nearest])) <= 90;
    } else if (backward === nearest) {
      movingForward = bearingDifference(bearing, bearingBetween(stops[nearest], stops[forward])) <= 90;
    } else {
      const forwardDiff = bearingDifference(bearing, bearingBetween(stops[nearest], stops[forward]));
      const backwardDiff = bearingDifference(bearing, bearingBetween(stops[nearest], stops[backward]));
      movingForward = forwardDiff <= backwardDiff;
    }
  }

  const target = movingForward ? forward : backward;
  // Sin más paradas en ese sentido, la más cercana es el final del recorrido.
  if (target === nearest) return {index: nearest, movingForward};
  return {
    index: hasPassedStop(location, stops[nearest], stops[target]) ? target : nearest,
    movingForward,
  };
}

/** Índice de la siguiente parada del bus (ver resolveNextStop). */
export function likelyNextStopIndex(location: EtaBusLocation, stops: EtaStop[], nearest: number): number {
  return resolveNextStop(location, stops, nearest).index;
}

export function effectiveSpeedMps(reportedSpeed: number, params: EtaParams = DEFAULT_ETA_PARAMS): number {
  const speed = Number.isFinite(reportedSpeed) && reportedSpeed > 0 ? reportedSpeed : 0;
  if (speed <= params.reliableSpeedMps) return params.fallbackSpeedMps;
  return speed * params.reportedSpeedWeight + params.fallbackSpeedMps * (1 - params.reportedSpeedWeight);
}

/**
 * Calcula el ETA del bus a la siguiente parada y a las paradas pendientes.
 * Devuelve null si no hay paradas.
 */
export function computeEta(
  location: EtaBusLocation,
  stops: EtaStop[],
  routePath: GeoPoint[],
  params: EtaParams = DEFAULT_ETA_PARAMS
): EtaResult | null {
  if (!stops.length) return null;

  const nearest = nearestIndex(stops, location);
  const {index: next, movingForward} = resolveNextStop(location, stops, nearest);
  const speed = effectiveSpeedMps(location.speed, params);

  // Trazado de referencia: Camino de la ruta o, si falta, la secuencia de paradas.
  const path = routePath.length >= 2 ? routePath : stops.map(({lat, lng}) => ({lat, lng}));
  const cumulative = cumulativeDistances(path);
  const busPathIndex = nearestIndex(path, location);

  const distanceTo = (stop: EtaStop): number => {
    if (path.length < 2 || busPathIndex < 0) return haversineMeters(location, stop);
    const stopPathIndex = nearestIndex(path, stop);
    return Math.abs(cumulative[stopPathIndex] - cumulative[busPathIndex]);
  };

  const order: number[] = [];
  if (movingForward) {
    for (let i = next; i < stops.length; i += 1) order.push(i);
  } else {
    for (let i = next; i >= 0; i -= 1) order.push(i);
  }

  const stopEtas: Record<string, number> = {};
  order.forEach((stopIndex, position) => {
    const stop = stops[stopIndex];
    // Se suma la permanencia de la propia parada y de las intermedias ya recorridas.
    const seconds = distanceTo(stop) / speed + params.dwellTimePerStopSeconds * (position + 1);
    stopEtas[stop.id] = Math.max(1, Math.round(seconds / 60));
  });

  const nextStop = stops[next];
  return {
    nextStopId: nextStop.id,
    nextStopName: nextStop.name,
    nextStopEtaMinutes: stopEtas[nextStop.id],
    distanceMeters: Math.round(distanceTo(nextStop)),
    speedUsedMps: Math.round(speed * 100) / 100,
    movingForward,
    stopEtas,
  };
}

/** Lee el trazado de la ruta tanto en formato {lat, lng} como [lat, lng]. */
export function readPath(value: unknown): GeoPoint[] {
  if (!Array.isArray(value)) return [];
  const points: GeoPoint[] = [];
  for (const item of value) {
    let lat: unknown;
    let lng: unknown;
    if (Array.isArray(item)) {
      [lat, lng] = item;
    } else if (item && typeof item === "object") {
      const raw = item as Record<string, unknown>;
      lat = raw["lat"] ?? raw["latitude"] ?? raw["Latitud"] ?? raw["latitud"];
      lng = raw["lng"] ?? raw["longitude"] ?? raw["Longitud"] ?? raw["longitud"];
    }
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (lat !== undefined && lng !== undefined && Number.isFinite(latNum) && Number.isFinite(lngNum)) {
      points.push({lat: latNum, lng: lngNum});
    }
  }
  return points;
}

/** Indica si vale la pena reescribir el documento de ETA (evita escrituras redundantes). */
export function etaChanged(previous: Record<string, unknown> | undefined, next: EtaResult, rutaId: string): boolean {
  if (!previous) return true;
  if (previous["rutaId"] !== rutaId) return true;
  if (previous["proximaParadaId"] !== next.nextStopId) return true;
  if (previous["etaProximaParadaMin"] !== next.nextStopEtaMinutes) return true;
  const prevEtas = (previous["etasParadas"] ?? {}) as Record<string, unknown>;
  const keys = Object.keys(next.stopEtas);
  if (keys.length !== Object.keys(prevEtas).length) return true;
  return keys.some((key) => prevEtas[key] !== next.stopEtas[key]);
}
