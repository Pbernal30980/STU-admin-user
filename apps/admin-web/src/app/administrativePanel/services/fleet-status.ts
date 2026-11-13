/**
 * Utilidades puras para el mapa de flota (RF-ADM-06). Sin dependencias de Angular ni Firebase
 * para poder probarlas de forma aislada.
 */

/** Más de este tiempo sin reportar indica un bus con señal intermitente o detenido sin conexión. */
export const STALE_AFTER_MS = 60_000;

export type FleetFreshness = 'fresh' | 'stale';

export interface FleetLocation {
  busId: string;
  lat: number;
  lng: number;
  timestampMs: number;
  speedMps: number;
  driverId: string;
}

export function freshnessOf(timestampMs: number, nowMs: number): FleetFreshness {
  return nowMs - timestampMs > STALE_AFTER_MS ? 'stale' : 'fresh';
}

/** Texto corto en español: "hace 8 s", "hace 3 min", "hace 2 h". */
export function formatAgo(timestampMs: number, nowMs: number): string {
  const seconds = Math.max(0, Math.round((nowMs - timestampMs) / 1000));
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  return `hace ${Math.floor(minutes / 60)} h`;
}

export function speedKmh(speedMps: number): number {
  return Number.isFinite(speedMps) && speedMps > 0 ? Math.round(speedMps * 3.6) : 0;
}

/** Convierte un documento de ubicaciones_activas; devuelve null si no tiene coordenadas válidas. */
export function toFleetLocation(id: string, data: Record<string, unknown>): FleetLocation | null {
  const lat = Number(data['latitud']);
  const lng = Number(data['longitud']);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return null;
  }
  return {
    busId: typeof data['busId'] === 'string' && data['busId'] ? (data['busId'] as string) : id,
    lat,
    lng,
    timestampMs: toMillis(data['timestamp']),
    speedMps: Number(data['speed']) || 0,
    driverId: typeof data['driverId'] === 'string' ? (data['driverId'] as string) : '',
  };
}

function toMillis(value: unknown): number {
  if (value && typeof value === 'object' && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}
