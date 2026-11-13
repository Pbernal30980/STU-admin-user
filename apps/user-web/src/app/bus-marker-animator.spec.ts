import * as L from 'leaflet';
import {
  BusMarkerAnimator,
  BusMarkerState,
  MAX_ANIMATION_MS,
  MIN_ANIMATION_MS,
  animationDurationMs,
  distanceMeters,
  interpolate,
} from './bus-marker-animator';

const state = (lat: number, lng: number, timestampMs: number, extra: Partial<BusMarkerState> = {}): BusMarkerState => ({
  busId: 'bus1',
  lat,
  lng,
  timestampMs,
  iconColor: '#16a34a',
  popupHtml: '<p>Bus</p>',
  ...extra,
});

describe('animationDurationMs', () => {
  it('usa el intervalo entre muestras, acotado', () => {
    expect(animationDurationMs(0, 5000, 40)).toBe(5000);
    expect(animationDurationMs(0, 30000, 40)).toBe(MAX_ANIMATION_MS);
    expect(animationDurationMs(0, 200, 40)).toBe(MIN_ANIMATION_MS);
  });

  it('no anima saltos grandes ni movimientos mínimos', () => {
    expect(animationDurationMs(0, 5000, 800)).toBe(0);
    expect(animationDurationMs(0, 5000, 0.2)).toBe(0);
  });
});

describe('interpolate', () => {
  it('avanza en línea recta y se limita a [0, 1]', () => {
    const from = { lat: 3.9, lng: -76.5 };
    const to = { lat: 4.0, lng: -76.4 };
    expect(interpolate(from, to, 0.5).lat).toBeCloseTo(3.95, 10);
    expect(interpolate(from, to, 2)).toEqual(to);
    expect(interpolate(from, to, -1)).toEqual(from);
  });
});

describe('BusMarkerAnimator', () => {
  let frames: FrameRequestCallback[];
  let now: number;

  beforeEach(() => {
    frames = [];
    now = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  const runFrame = (atMs: number) => {
    now = atMs;
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(atMs));
  };

  it('reutiliza el marcador y lo desliza hasta la nueva posición', () => {
    const layer = L.layerGroup();
    const animator = new BusMarkerAnimator(layer);

    animator.sync([state(3.9, -76.5, 0)]);
    const marker = layer.getLayers()[0] as L.Marker;

    // ~44 m más al norte, 5 s después
    animator.sync([state(3.9004, -76.5, 5000)]);
    expect(layer.getLayers()).toHaveLength(1);
    expect(layer.getLayers()[0]).toBe(marker);

    runFrame(2500); // mitad del recorrido
    expect(marker.getLatLng().lat).toBeCloseTo(3.9002, 6);

    runFrame(5000); // fin
    expect(marker.getLatLng().lat).toBeCloseTo(3.9004, 6);
    expect(frames).toHaveLength(0);
  });

  it('salta sin animar cuando la distancia es demasiado grande', () => {
    const layer = L.layerGroup();
    const animator = new BusMarkerAnimator(layer);
    animator.sync([state(3.9, -76.5, 0)]);

    animator.sync([state(3.95, -76.5, 5000)]); // ~5,5 km
    const marker = layer.getLayers()[0] as L.Marker;
    expect(marker.getLatLng().lat).toBeCloseTo(3.95, 6);
    expect(distanceMeters({ lat: 3.9, lng: -76.5 }, { lat: 3.95, lng: -76.5 })).toBeGreaterThan(500);
  });

  it('quita el marcador cuando el bus deja de estar visible', () => {
    const layer = L.layerGroup();
    const animator = new BusMarkerAnimator(layer);
    animator.sync([state(3.9, -76.5, 0)]);

    animator.sync([]);
    expect(layer.getLayers()).toHaveLength(0);
  });
});
