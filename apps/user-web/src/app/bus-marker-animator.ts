import * as L from 'leaflet';

/**
 * Movimiento fluido de los marcadores de bus.
 *
 * La app del conductor envía una posición cada 5 s (en movimiento) o cada 30 s (detenido).
 * En lugar de "saltar" de un punto al siguiente, el marcador se desliza en línea recta desde
 * donde está dibujado hasta la nueva posición, durante un tiempo parecido al intervalo entre
 * muestras. Así el bus avanza de forma continua a la vista del pasajero.
 *
 * Es solo presentación: los datos (ETA, latencia, historial) usan siempre la última posición real.
 */
export interface BusMarkerState {
  busId: string;
  lat: number;
  lng: number;
  timestampMs: number;
  iconColor: string;
  popupHtml: string;
}

/** Más allá de esta distancia se asume un salto (reconexión, GPS) y no se anima. */
export const MAX_ANIMATED_JUMP_M = 500;
export const MIN_ANIMATION_MS = 800;
export const MAX_ANIMATION_MS = 6000;

export function distanceMeters(a: L.LatLngLiteral, b: L.LatLngLiteral): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Duración del deslizamiento: el intervalo entre las dos muestras (acotado), para que el bus
 * llegue a la nueva posición más o menos cuando llega la siguiente muestra.
 */
export function animationDurationMs(previousTimestampMs: number, nextTimestampMs: number, distanceM: number): number {
  if (distanceM < 1 || distanceM > MAX_ANIMATED_JUMP_M) return 0;
  const interval = nextTimestampMs - previousTimestampMs;
  if (!Number.isFinite(interval) || interval <= 0) return MIN_ANIMATION_MS;
  return Math.min(MAX_ANIMATION_MS, Math.max(MIN_ANIMATION_MS, interval));
}

export function interpolate(from: L.LatLngLiteral, to: L.LatLngLiteral, t: number): L.LatLngLiteral {
  const k = Math.min(1, Math.max(0, t));
  return { lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k };
}

function busIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'stu-bus-marker',
    html: `
      <div style="position: relative; width: 26px; height: 26px; border-radius: 50%; border: 2px solid #ffffff; background: ${color}; box-shadow: 0 8px 20px rgba(15, 23, 42, 0.35); display: flex; align-items: center; justify-content: center;">
        <span style="font-size: 12px; color: #ffffff; line-height: 1;">🚌</span>
      </div>
    `,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

interface Tracked {
  marker: L.Marker;
  target: L.LatLngLiteral;
  timestampMs: number;
  color: string;
  frame: number | null;
}

export class BusMarkerAnimator {
  private readonly tracked = new Map<string, Tracked>();

  /** `runOutside` evita que cada cuadro de la animación dispare la detección de cambios de Angular. */
  constructor(
    private readonly layer: L.LayerGroup,
    private readonly runOutside: (fn: () => void) => void = (fn) => fn(),
  ) {}

  sync(states: BusMarkerState[]): void {
    const visibleIds = new Set(states.map((state) => state.busId));

    for (const [busId, item] of this.tracked) {
      if (!visibleIds.has(busId)) {
        this.stop(item);
        this.layer.removeLayer(item.marker);
        this.tracked.delete(busId);
      }
    }

    for (const state of states) {
      const target = { lat: state.lat, lng: state.lng };
      const item = this.tracked.get(state.busId);

      if (!item) {
        const marker = L.marker(target, { icon: busIcon(state.iconColor) }).bindPopup(state.popupHtml);
        marker.addTo(this.layer);
        this.tracked.set(state.busId, { marker, target, timestampMs: state.timestampMs, color: state.iconColor, frame: null });
        continue;
      }

      if (item.color !== state.iconColor) {
        item.marker.setIcon(busIcon(state.iconColor));
        item.color = state.iconColor;
      }
      item.marker.setPopupContent(state.popupHtml);

      if (state.timestampMs === item.timestampMs && target.lat === item.target.lat && target.lng === item.target.lng) {
        continue;
      }

      const from = item.marker.getLatLng();
      const duration = animationDurationMs(item.timestampMs, state.timestampMs, distanceMeters(from, target));
      item.target = target;
      item.timestampMs = state.timestampMs;
      this.animate(item, { lat: from.lat, lng: from.lng }, target, duration);
    }
  }

  clear(): void {
    for (const item of this.tracked.values()) {
      this.stop(item);
      this.layer.removeLayer(item.marker);
    }
    this.tracked.clear();
  }

  private animate(item: Tracked, from: L.LatLngLiteral, to: L.LatLngLiteral, durationMs: number): void {
    this.stop(item);
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (durationMs <= 0 || hidden || typeof requestAnimationFrame !== 'function') {
      item.marker.setLatLng(to);
      return;
    }

    const start = performance.now();
    this.runOutside(() => {
      const step = (now: number) => {
        const t = (now - start) / durationMs;
        item.marker.setLatLng(interpolate(from, to, t));
        item.frame = t < 1 ? requestAnimationFrame(step) : null;
      };
      item.frame = requestAnimationFrame(step);
    });
  }

  private stop(item: Tracked): void {
    if (item.frame !== null) {
      cancelAnimationFrame(item.frame);
      item.frame = null;
    }
  }
}
