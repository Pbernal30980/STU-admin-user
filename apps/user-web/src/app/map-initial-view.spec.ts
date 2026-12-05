import { FALLBACK_CENTER, MapArea, areaOf, chooseInitialView, isNearArea } from './map-initial-view';

const calima = [
  { lat: 3.9317, lng: -76.4847 },
  { lat: 3.8802, lng: -76.5388 },
];
const tulua = [
  { lat: 4.0847, lng: -76.1954 },
  { lat: 4.0700, lng: -76.2000 },
];

describe('map-initial-view', () => {
  it('encuadra la zona de las rutas cuando no hay ubicación del pasajero', () => {
    const view = chooseInitialView(calima, null);
    expect(view.kind).toBe('area');
    if (view.kind === 'area') {
      expect(view.area.south).toBeCloseTo(3.8802);
      expect(view.area.north).toBeCloseTo(3.9317);
      expect(view.area.west).toBeCloseTo(-76.5388);
      expect(view.area.east).toBeCloseTo(-76.4847);
    }
  });

  it('incluye rutas de municipios distintos en un solo encuadre', () => {
    const view = chooseInitialView([...calima, ...tulua], null);
    expect(view.kind).toBe('area');
    if (view.kind === 'area') {
      expect(view.area.south).toBeCloseTo(3.8802);
      expect(view.area.north).toBeCloseTo(4.0847);
    }
  });

  it('centra en el pasajero si está dentro de la zona de rutas o cerca', () => {
    const user = { lat: 3.92, lng: -76.50 };
    expect(chooseInitialView(calima, user)).toEqual({ kind: 'user', center: user, zoom: 15 });
  });

  it('no centra en el pasajero si está lejos de todas las rutas', () => {
    const bogota = { lat: 4.711, lng: -74.0721 };
    expect(chooseInitialView(calima, bogota).kind).toBe('area');
  });

  it('usa la ubicación del pasajero o el centro de respaldo si no hay rutas', () => {
    const user = { lat: 4.711, lng: -74.0721 };
    expect(chooseInitialView([], user)).toEqual({ kind: 'user', center: user, zoom: 15 });
    expect(chooseInitialView([], null)).toEqual({ kind: 'fallback', center: FALLBACK_CENTER, zoom: 14 });
  });

  it('ignora coordenadas inválidas o en (0, 0)', () => {
    expect(areaOf([{ lat: 0, lng: 0 }, { lat: Number.NaN, lng: 1 }])).toBeNull();
    expect(areaOf([{ lat: 0, lng: 0 }, ...calima])?.south).toBeCloseTo(3.8802);
  });

  it('considera cerca un punto a menos de 5 km del borde de la zona', () => {
    const area = areaOf(calima) as MapArea;
    expect(isNearArea({ lat: 3.9317 + 0.04, lng: -76.4847 }, area)).toBe(true); // ~4,5 km al norte
    expect(isNearArea({ lat: 3.9317 + 0.06, lng: -76.4847 }, area)).toBe(false); // ~6,7 km al norte
  });
});
