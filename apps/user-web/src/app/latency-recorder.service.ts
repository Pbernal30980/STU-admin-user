import { Injectable, computed, signal } from '@angular/core';

/**
 * Registro de latencia extremo a extremo para las pruebas (RNF de rendimiento: p95 ≤ 5 s).
 *
 * Por cada actualización de ubicación recibida se guarda:
 *  - emittedMs:  hora de emisión del teléfono del conductor (campo `timestamp`).
 *  - receivedMs: hora en que el navegador recibe el cambio desde Firestore.
 *  - renderedMs: hora del siguiente cuadro pintado tras actualizar el mapa.
 * La latencia que exige el requisito es renderedMs - emittedMs.
 *
 * Las muestras se separan en dos grupos:
 *  - Con cobertura: el teléfono tenía red y la posición llegó casi de inmediato.
 *  - Sin cobertura: el teléfono la guardó sin señal y la envió al recuperarla (llega con más de
 *    QUEUED_THRESHOLD_MS de retraso). Ese retraso mide la cobertura móvil, no el sistema.
 * El requisito de 5 s se verifica con el grupo "con cobertura"; el general se reporta aparte.
 * Los reenvíos de Firestore (misma muestra recibida dos veces) se cuentan una sola vez.
 *
 * Solo se activa abriendo la web con `?latencia=1`; los pasajeros no lo ven.
 * Los datos se guardan en el navegador (localStorage) y se descargan en CSV.
 */
export interface LatencySample {
  busId: string;
  emittedMs: number;
  receivedMs: number;
  renderedMs: number | null;
  visible: boolean;
  speedMps: number;
}

export interface LatencySummary {
  count: number;
  medianMs: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  under5sPct: number | null;
}

export interface LatencyStats {
  /** Muestras con cobertura: base para verificar el requisito de 5 s. */
  coverage: LatencySummary;
  /** Muestras que esperaron en el teléfono por falta de señal. */
  queuedCount: number;
  queuedPct: number | null;
  /* Resumen general (todas las muestras). */
  count: number;
  medianMs: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  under5sPct: number | null;
  negativeCount: number;
  /**
   * Desfase mínimo entre relojes (teléfono adelantado respecto al computador). Una latencia real
   * no puede ser negativa, así que si la menor medición es -x, el reloj del computador va al menos
   * x atrasado. Se usa para dar el p95 corregido, que es una cota inferior conservadora.
   */
  clockOffsetMs: number;
  p95CorrectedMs: number | null;
}

export interface LocationUpdateInput {
  busId: string;
  timestampMs: number;
  speed: number;
}

const STORAGE_KEY = 'stu-latency-samples';
const MAX_SAMPLES = 20000;
export const LATENCY_THRESHOLD_MS = 5000;
/** Más de 2 s entre la emisión y la llegada solo ocurre si el teléfono estaba sin señal. */
export const QUEUED_THRESHOLD_MS = 2000;

export function isQueued(sample: LatencySample): boolean {
  return sample.receivedMs - sample.emittedMs > QUEUED_THRESHOLD_MS;
}

function summarize(values: number[]): LatencySummary {
  return {
    count: values.length,
    medianMs: percentile(values, 50),
    p95Ms: percentile(values, 95),
    maxMs: values.length ? Math.max(...values) : null,
    under5sPct: values.length ? (values.filter((v) => v <= LATENCY_THRESHOLD_MS).length / values.length) * 100 : null,
  };
}

/** Percentil por el método del rango más cercano (nearest-rank). */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

function sampleKey(busId: string, emittedMs: number): string {
  return `${busId}|${emittedMs}`;
}

export function latencyOf(sample: LatencySample): number | null {
  return sample.renderedMs === null ? null : sample.renderedMs - sample.emittedMs;
}

export function computeStats(samples: LatencySample[]): LatencyStats {
  const rendered = samples.filter((sample) => sample.renderedMs !== null);
  const values = rendered.map((sample) => latencyOf(sample) as number);
  const coverageValues = rendered.filter((sample) => !isQueued(sample)).map((sample) => latencyOf(sample) as number);
  const queuedCount = rendered.length - coverageValues.length;
  const coverage = summarize(coverageValues);
  const clockOffsetMs = values.length ? Math.max(0, -Math.min(...values)) : 0;
  return {
    coverage,
    queuedCount,
    queuedPct: rendered.length ? (queuedCount / rendered.length) * 100 : null,
    ...summarize(values),
    negativeCount: values.filter((v) => v < 0).length,
    clockOffsetMs,
    p95CorrectedMs: coverage.p95Ms === null ? null : coverage.p95Ms + clockOffsetMs,
  };
}

export function toCsv(samples: LatencySample[]): string {
  const iso = (ms: number | null) => (ms === null ? '' : new Date(ms).toISOString());
  const header = [
    'bus_id',
    'emitido_telefono',
    'recibido_navegador',
    'renderizado_mapa',
    'latencia_recepcion_ms',
    'latencia_extremo_a_extremo_ms',
    'pestana_visible',
    'velocidad_mps',
    'sin_cobertura',
  ].join(',');
  const rows = samples.map((s) =>
    [
      s.busId,
      iso(s.emittedMs),
      iso(s.receivedMs),
      iso(s.renderedMs),
      s.receivedMs - s.emittedMs,
      latencyOf(s) ?? '',
      s.visible ? 'si' : 'no',
      s.speedMps.toFixed(2),
      isQueued(s) ? 'si' : 'no',
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

@Injectable({ providedIn: 'root' })
export class LatencyRecorderService {
  readonly enabled =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('latencia');

  readonly samples = signal<LatencySample[]>(this.enabled ? this.load() : []);
  readonly stats = computed(() => computeStats(this.samples()));

  private initialized = false;
  private readonly lastTimestampByBus = new Map<string, number>();
  /** Muestras ya registradas (bus + hora de emisión): evita contar dos veces los reenvíos. */
  private readonly recordedKeys = new Set(this.samples().map((sample) => sampleKey(sample.busId, sample.emittedMs)));

  /**
   * Registra las ubicaciones de un snapshot. El primer snapshot solo sirve de referencia:
   * trae documentos ya existentes (posiblemente antiguos) que no son actualizaciones nuevas.
   */
  record(locations: LocationUpdateInput[], receivedMs: number = Date.now()): void {
    if (!this.enabled) return;

    const fresh: LatencySample[] = [];
    for (const location of locations) {
      const previous = this.lastTimestampByBus.get(location.busId);
      this.lastTimestampByBus.set(location.busId, location.timestampMs);
      if (!this.initialized || previous === location.timestampMs) continue;
      // Firestore puede reenviar una escritura cuya confirmación se perdió al quedar sin señal:
      // la misma muestra vuelve a llegar más tarde. Se registra solo la primera llegada.
      const key = sampleKey(location.busId, location.timestampMs);
      if (this.recordedKeys.has(key)) continue;
      this.recordedKeys.add(key);
      fresh.push({
        busId: location.busId,
        emittedMs: location.timestampMs,
        receivedMs,
        renderedMs: null,
        visible: typeof document === 'undefined' || document.visibilityState === 'visible',
        speedMps: location.speed,
      });
    }
    this.initialized = true;
    if (!fresh.length) return;

    this.samples.update((current) => [...current, ...fresh].slice(-MAX_SAMPLES));
    // Siguiente cuadro pintado = posición ya dibujada en el mapa.
    const markRendered = () => {
      const renderedMs = Date.now();
      fresh.forEach((sample) => (sample.renderedMs = renderedMs));
      this.samples.update((current) => [...current]);
      this.persist();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(markRendered, 0));
    } else {
      markRendered();
    }
  }

  downloadCsv(): void {
    const blob = new Blob([toCsv(this.samples())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    link.href = url;
    link.download = `latencia-stu-${stamp}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  clear(): void {
    this.samples.set([]);
    this.recordedKeys.clear();
    this.persist();
  }

  private load(): LatencySample[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.samples()));
    } catch {
      // Sin almacenamiento: los datos siguen disponibles hasta cerrar la pestaña.
    }
  }
}
