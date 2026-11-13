import { STALE_AFTER_MS, formatAgo, freshnessOf, speedKmh, toFleetLocation } from './fleet-status';

describe('fleet-status (RF-ADM-06)', () => {
  it('marca como sin reportar un bus que lleva más de un minuto sin actualizar', () => {
    expect(freshnessOf(0, 30_000)).toBe('fresh');
    expect(freshnessOf(0, STALE_AFTER_MS)).toBe('fresh');
    expect(freshnessOf(0, STALE_AFTER_MS + 1)).toBe('stale');
  });

  it('describe la antigüedad en segundos, minutos u horas', () => {
    expect(formatAgo(0, 8_000)).toBe('hace 8 s');
    expect(formatAgo(0, 3 * 60_000 + 5_000)).toBe('hace 3 min');
    expect(formatAgo(0, 2 * 3_600_000)).toBe('hace 2 h');
    expect(formatAgo(10_000, 0)).toBe('hace 0 s'); // relojes desfasados
  });

  it('convierte la velocidad a km/h', () => {
    expect(speedKmh(5)).toBe(18);
    expect(speedKmh(-1)).toBe(0);
    expect(speedKmh(Number.NaN)).toBe(0);
  });

  it('lee un documento de ubicaciones_activas con marca temporal de Firestore', () => {
    const location = toFleetLocation('bus1', {
      latitud: 3.93,
      longitud: -76.48,
      timestamp: { toMillis: () => 1234 },
      speed: 4.2,
      driverId: 'uid1',
    });
    expect(location).toEqual({ busId: 'bus1', lat: 3.93, lng: -76.48, timestampMs: 1234, speedMps: 4.2, driverId: 'uid1' });
  });

  it('descarta documentos sin coordenadas válidas', () => {
    expect(toFleetLocation('bus1', { latitud: 'x', longitud: -76 })).toBeNull();
    expect(toFleetLocation('bus1', { latitud: 120, longitud: -76 })).toBeNull();
  });
});
