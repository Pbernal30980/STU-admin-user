import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { DEFAULT_REGION_CENTER, MapRegionService } from './map-region.service';
import { GtuStopsService } from './gtu-stops.service';

describe('MapRegionService', () => {
  const stops = signal<Array<{ latitude: number; longitude: number }>>([]);
  const originalGeolocation = navigator.geolocation;

  function setGeolocation(impl: Partial<Geolocation> | undefined) {
    Object.defineProperty(navigator, 'geolocation', { value: impl, configurable: true });
  }

  beforeEach(() => {
    localStorage.clear();
    stops.set([]);
    TestBed.configureTestingModule({
      providers: [MapRegionService, { provide: GtuStopsService, useValue: { stops } }],
    });
  });

  afterEach(() => setGeolocation(originalGeolocation));

  it('uses the browser location without drawing anything and remembers it', async () => {
    setGeolocation({
      getCurrentPosition: (ok: PositionCallback) =>
        ok({ coords: { latitude: 4.1, longitude: -76.2 } } as GeolocationPosition),
    });
    const service = TestBed.inject(MapRegionService);

    await expect(service.resolveCenter()).resolves.toEqual([4.1, -76.2]);
    expect(service.initialCenter()).toEqual([4.1, -76.2]);
  });

  it('falls back to the centroid of the registered stops when location is denied', async () => {
    setGeolocation({
      getCurrentPosition: (_ok: PositionCallback, fail?: PositionErrorCallback | null) =>
        fail?.({ code: 1 } as GeolocationPositionError),
    });
    stops.set([
      { latitude: 3.9, longitude: -76.5 },
      { latitude: 3.92, longitude: -76.48 },
    ]);
    const service = TestBed.inject(MapRegionService);

    const [lat, lng] = await service.resolveCenter();
    expect(lat).toBeCloseTo(3.91, 5);
    expect(lng).toBeCloseTo(-76.49, 5);
  });

  it('uses the default region when there is no location nor stops', async () => {
    setGeolocation(undefined);
    const service = TestBed.inject(MapRegionService);

    expect(service.initialCenter()).toEqual(DEFAULT_REGION_CENTER);
    await expect(service.resolveCenter()).resolves.toEqual(DEFAULT_REGION_CENTER);
  }, 10000);
});
