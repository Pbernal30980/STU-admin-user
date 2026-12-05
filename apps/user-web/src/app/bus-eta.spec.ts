import { EtaStop, computeEta, hasPassedStop } from './bus-eta';

// Mismos casos que functions/src/eta.test.ts: este archivo es copia de functions/src/eta.ts.
describe('bus-eta', () => {
  // Ruta recta sur → norte de ~2,2 km con 3 paradas.
  const stops: EtaStop[] = [
    { id: 'p1', name: 'Parque', lat: 3.93, lng: -76.495 },
    { id: 'p2', name: 'Hospital', lat: 3.94, lng: -76.495 },
    { id: 'p3', name: 'Ciudadela', lat: 3.95, lng: -76.495 },
  ];
  const path = Array.from({ length: 21 }, (_, i) => ({ lat: 3.93 + i * 0.001, lng: -76.495 }));
  const bus = (lat: number, bearing: number) => ({ lat, lng: -76.495, speed: 0, bearing });

  it('calcula el ETA a la siguiente parada y a las pendientes', () => {
    const eta = computeEta(bus(3.934, 1), stops, path);

    expect(eta?.nextStopId).toBe('p2');
    expect(eta?.movingForward).toBe(true);
    // ~667 m a 5 m/s + 30 s de permanencia → 3 min; p3: ~1.779 m + 2 × 30 s → 7 min
    expect(eta?.stopEtas).toEqual({ p2: 3, p3: 7 });
  });

  it('no salta la parada a la que el bus se está acercando', () => {
    const eta = computeEta(bus(3.938, 1), stops, path);

    expect(eta?.nextStopId).toBe('p2');
    expect(Object.keys(eta?.stopEtas ?? {})).toEqual(['p2', 'p3']);
  });

  it('pasa a la parada siguiente solo cuando deja atrás la actual', () => {
    expect(computeEta(bus(3.9399, 1), stops, path)?.nextStopId).toBe('p2');
    expect(computeEta(bus(3.9403, 1), stops, path)?.nextStopId).toBe('p3');
  });

  it('en sentido inverso recorre las paradas hacia el inicio de la ruta', () => {
    const approaching = computeEta(bus(3.9402, 180), stops, path);
    expect(approaching?.movingForward).toBe(false);
    expect(Object.keys(approaching?.stopEtas ?? {})).toEqual(['p2', 'p1']);

    const passed = computeEta(bus(3.9398, 180), stops, path);
    expect(passed?.movingForward).toBe(false);
    expect(Object.keys(passed?.stopEtas ?? {})).toEqual(['p1']);
  });

  it('sin trazado mide sobre la secuencia de paradas', () => {
    const eta = computeEta(bus(3.938, 1), stops, []);

    expect(eta?.nextStopId).toBe('p2');
  });

  it('devuelve null si la ruta no tiene paradas', () => {
    expect(computeEta(bus(3.93, 0), [], path)).toBeNull();
  });

  it('hasPassedStop compara la posición del bus con el tramo hacia la parada siguiente', () => {
    const [p1, p2, p3] = stops;

    expect(hasPassedStop({ lat: 3.9401, lng: -76.495 }, p2, p3)).toBe(true);
    expect(hasPassedStop({ lat: 3.9399, lng: -76.495 }, p2, p3)).toBe(false);
    expect(hasPassedStop({ lat: 3.9399, lng: -76.495 }, p2, p1)).toBe(true);
    // Justo en la parada todavía no se considera superada.
    expect(hasPassedStop(p2, p2, p3)).toBe(false);
  });
});
