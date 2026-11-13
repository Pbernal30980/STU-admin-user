import { Injectable, inject } from '@angular/core';
import { GtuStopsService } from './gtu-stops.service';

export type LatLngTuple = [number, number];

/** Calima El Darién (caso de estudio): último recurso cuando no hay otra referencia. */
export const DEFAULT_REGION_CENTER: LatLngTuple = [3.9333, -76.4833];

const STORAGE_KEY = 'stu.mapRegionCenter';

/**
 * Centro inicial de los mapas del panel, dinámico según la región del administrador:
 *  1. Ubicación aproximada del navegador (no se dibuja ningún marcador).
 *  2. Si no hay permiso o falla: centro de las paradas registradas.
 *  3. Si no hay paradas: Calima El Darién.
 * El último centro resuelto se recuerda para abrir los mapas directamente en la región.
 */
@Injectable({ providedIn: 'root' })
export class MapRegionService {
  private readonly stopsService = inject(GtuStopsService);
  private pending: Promise<LatLngTuple> | null = null;

  /** Centro disponible de inmediato (sin esperar la geolocalización). */
  initialCenter(): LatLngTuple {
    return this.readStored() ?? this.stopsCentroid() ?? DEFAULT_REGION_CENTER;
  }

  /** Centro de la región actual; la geolocalización se pide una sola vez por sesión. */
  resolveCenter(): Promise<LatLngTuple> {
    this.pending ??= this.locate().then(
      (center) => {
        this.store(center);
        return center;
      },
      async () => (await this.waitForStopsCentroid()) ?? this.readStored() ?? DEFAULT_REGION_CENTER,
    );
    return this.pending;
  }

  /** Las paradas llegan por un listener de Firestore: se esperan unos segundos antes de rendirse. */
  private async waitForStopsCentroid(maxWaitMs = 3000): Promise<LatLngTuple | null> {
    const startedAt = Date.now();
    let centroid = this.stopsCentroid();
    while (!centroid && Date.now() - startedAt < maxWaitMs) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      centroid = this.stopsCentroid();
    }
    return centroid;
  }

  private locate(): Promise<LatLngTuple> {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        reject(new Error('Geolocalización no disponible'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => resolve([position.coords.latitude, position.coords.longitude]),
        reject,
        // Precisión baja: basta con conocer la región, no la posición exacta.
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 30 * 60 * 1000 },
      );
    });
  }

  private stopsCentroid(): LatLngTuple | null {
    const stops = this.stopsService
      .stops()
      .filter((stop) => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude) && stop.latitude !== 0 && stop.longitude !== 0);
    if (!stops.length) {
      return null;
    }
    const lat = stops.reduce((sum, stop) => sum + stop.latitude, 0) / stops.length;
    const lng = stops.reduce((sum, stop) => sum + stop.longitude, 0) / stops.length;
    return [lat, lng];
  }

  private readStored(): LatLngTuple | null {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      return Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n))
        ? [value[0], value[1]]
        : null;
    } catch {
      return null;
    }
  }

  private store(center: LatLngTuple): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(center));
    } catch {
      // Sin almacenamiento disponible: se resolverá de nuevo en la próxima sesión.
    }
  }
}
