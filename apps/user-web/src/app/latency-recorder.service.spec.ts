import { TestBed } from '@angular/core/testing';
import { LatencyRecorderService, LatencySample, computeStats, isQueued, percentile, toCsv } from './latency-recorder.service';

const sample = (emittedMs: number, renderedMs: number | null, receivedMs?: number): LatencySample => ({
  busId: 'bus1',
  emittedMs,
  receivedMs: receivedMs ?? renderedMs ?? emittedMs,
  renderedMs,
  visible: true,
  speedMps: 5,
});

describe('percentile', () => {
  it('usa el rango más cercano', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(95);
    expect(percentile(values, 100)).toBe(100);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBeNull();
  });
});

describe('computeStats', () => {
  it('calcula mediana, p95, máximo y porcentaje bajo 5 s', () => {
    // 19 muestras de 1 s y 1 muestra de 12 s (corte de señal)
    const samples = [...Array.from({ length: 19 }, () => sample(0, 1000)), sample(0, 12000)];
    const stats = computeStats(samples);

    expect(stats.count).toBe(20);
    expect(stats.medianMs).toBe(1000);
    expect(stats.p95Ms).toBe(1000);
    expect(stats.maxMs).toBe(12000);
    expect(stats.under5sPct).toBe(95);
  });

  it('estima el desfase de relojes y corrige el p95 con él', () => {
    // 20 muestras: la menor es -300 ms, el p95 medido es 200 ms
    const samples = [sample(0, -300), ...Array.from({ length: 18 }, () => sample(0, 100)), sample(0, 200)];
    const stats = computeStats(samples);

    expect(stats.clockOffsetMs).toBe(300);
    expect(stats.p95Ms).toBe(100);
    expect(stats.p95CorrectedMs).toBe(400);
  });

  it('ignora muestras aún no dibujadas y cuenta las negativas (relojes desfasados)', () => {
    const stats = computeStats([sample(0, null), sample(2000, 1500)]);
    expect(stats.count).toBe(1);
    expect(stats.negativeCount).toBe(1);
  });
});

describe('separación con / sin cobertura', () => {
  it('clasifica como sin cobertura lo que llegó con más de 2 s de retraso', () => {
    expect(isQueued(sample(0, 300, 290))).toBe(false);
    expect(isQueued(sample(0, 61000, 60990))).toBe(true);
  });

  it('calcula el p95 con cobertura sin que lo dañen las zonas sin señal', () => {
    // 18 muestras con señal (0,2 s) y 2 que esperaron sin señal (60 s)
    const samples = [
      ...Array.from({ length: 18 }, () => sample(0, 200)),
      sample(0, 60000, 59990),
      sample(0, 55000, 54990),
    ];
    const stats = computeStats(samples);

    expect(stats.coverage.count).toBe(18);
    expect(stats.coverage.p95Ms).toBe(200);
    expect(stats.p95Ms).toBe(55000); // general: el valor 19 de 20 al ordenarlas
    expect(stats.queuedCount).toBe(2);
    expect(stats.queuedPct).toBe(10);
  });
});

describe('toCsv', () => {
  it('incluye encabezado y la latencia extremo a extremo', () => {
    const csv = toCsv([sample(Date.UTC(2026, 10, 7, 12), Date.UTC(2026, 10, 7, 12) + 1500)]);
    const [header, row] = csv.split('\n');
    expect(header).toContain('latencia_extremo_a_extremo_ms');
    expect(header.endsWith('sin_cobertura')).toBe(true);
    expect(row).toContain(',1500,');
  });
});

describe('LatencyRecorderService', () => {
  function createWithQuery(search: string) {
    window.history.pushState({}, '', '/' + search);
    TestBed.resetTestingModule();
    return TestBed.inject(LatencyRecorderService);
  }

  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('está desactivado sin ?latencia', () => {
    const service = createWithQuery('');
    service.record([{ busId: 'b', timestampMs: 1, speed: 0 }]);
    service.record([{ busId: 'b', timestampMs: 2, speed: 0 }]);
    jest.runAllTimers();
    expect(service.enabled).toBe(false);
    expect(service.samples().length).toBe(0);
  });

  it('no cuenta dos veces una muestra reenviada por Firestore al recuperar señal', () => {
    const service = createWithQuery('?latencia=1');

    service.record([{ busId: 'b', timestampMs: 1000, speed: 0 }], 1100); // referencia
    service.record([{ busId: 'b', timestampMs: 5000, speed: 5 }], 5100); // llega normal
    service.record([{ busId: 'b', timestampMs: 10000, speed: 5 }], 10100);
    service.record([{ busId: 'b', timestampMs: 5000, speed: 5 }], 48000); // reenvío de la de 5000
    service.record([{ busId: 'b', timestampMs: 15000, speed: 5 }], 48100); // cola sin señal
    jest.runAllTimers();

    expect(service.samples().map((s) => s.emittedMs)).toEqual([5000, 10000, 15000]);
    expect(service.stats().queuedCount).toBe(1);
  });

  it('ignora el primer snapshot y las repeticiones; registra solo actualizaciones nuevas', () => {
    const service = createWithQuery('?latencia=1');

    service.record([{ busId: 'b', timestampMs: 1000, speed: 0 }], 1500); // inicial: referencia
    service.record([{ busId: 'b', timestampMs: 1000, speed: 0 }], 1600); // sin cambio
    service.record([{ busId: 'b', timestampMs: 6000, speed: 5 }], 6800); // nueva
    jest.runAllTimers();

    const samples = service.samples();
    expect(samples.length).toBe(1);
    expect(samples[0].emittedMs).toBe(6000);
    expect(samples[0].receivedMs).toBe(6800);
    expect(samples[0].renderedMs).not.toBeNull();
  });
});
