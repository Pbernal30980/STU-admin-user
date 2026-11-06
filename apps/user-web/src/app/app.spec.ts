import { Firestore } from '@angular/fire/firestore';
import { TestBed } from '@angular/core/testing';
import { App } from './app';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class MockFirestore {},
  collection: jest.fn(() => ({})),
  onSnapshot: jest.fn((_reference, observer) => {
    observer({ docs: [] });
    return jest.fn();
  }),
}));

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: Firestore, useValue: {} }],
    }).compileComponents();
  });

  it('should render the public route map shell', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.user-shell')).not.toBeNull();
    expect(compiled.querySelector('h1')?.textContent).toContain('Rutas en tiempo real');
  });

  it('should center the initial map on the visitor location', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
    const setView = jest.fn();
    app.map = { setView };

    app.centerOnInitialUserLocation({ lat: 4.65, lng: -74.05, accuracy: 20 });

    expect(setView).toHaveBeenCalledWith([4.65, -74.05], 15);
    expect(app.shouldAutoFitMap).toBe(false);
  });

  it('should not recenter the map after the visitor has moved it', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
    const setView = jest.fn();
    app.map = { setView };
    app.hasUserInteractedWithMap = true;

    app.centerOnInitialUserLocation({ lat: 4.65, lng: -74.05, accuracy: 20 });

    expect(setView).not.toHaveBeenCalled();
  });

  it('should activate search mode and expand panel when typing a query', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.selectedRouteId.set('route-1');
    app.panelExpanded.set(false);
    app.setSearchQuery('centro');

    expect(app.searchModeActive()).toBe(true);
    expect(app.panelExpanded()).toBe(true);
  });

  it('should restore previous selected route and panel state when exiting search mode', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.routes.set([
      {
        id: 'route-1',
        name: 'Ruta Centro',
        description: 'Centro - norte',
        stopIds: ['stop-1'],
        etaLabel: '8 min',
        isActive: true,
        pathCoordinates: [],
      },
    ]);

    app.selectedRouteId.set('route-1');
    app.panelExpanded.set(false);
    app.setSearchQuery('centro');
    app.selectedRouteId.set(null);
    app.restorePanelContent();

    expect(app.searchModeActive()).toBe(false);
    expect(app.selectedRouteId()).toBe('route-1');
    expect(app.panelExpanded()).toBe(false);
  });

  it('should return search results when stop name matches the query', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.stops.set([
      {
        id: 'stop-1',
        name: 'Terminal Centro',
        description: 'Principal',
        latitude: 4.1,
        longitude: -76.1,
      },
    ]);

    app.routes.set([
      {
        id: 'route-1',
        name: 'Ruta Azul',
        description: 'Norte - Sur',
        stopIds: ['stop-1'],
        etaLabel: '10 min',
        isActive: true,
        pathCoordinates: [],
      },
    ]);

    app.setSearchQuery('terminal');

    expect(app.searchResultsCount()).toBe(1);
    expect(app.searchResultRoutes()[0].id).toBe('route-1');
  });

  it('should match routes by description when searching', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.routes.set([
      {
        id: 'route-2',
        name: 'Ruta Verde',
        description: 'Universidad - Centro',
        stopIds: [],
        etaLabel: '6 min',
        isActive: true,
        pathCoordinates: [],
      },
    ]);

    app.setSearchQuery('universidad');

    expect(app.searchResultsCount()).toBe(1);
    expect(app.searchResultRoutes()[0].id).toBe('route-2');
  });

  it('should restore to no selection if previous route no longer exists', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.routes.set([
      {
        id: 'route-1',
        name: 'Ruta Centro',
        description: 'Centro',
        stopIds: [],
        etaLabel: '8 min',
        isActive: true,
        pathCoordinates: [],
      },
    ]);

    app.selectedRouteId.set('route-1');
    app.panelExpanded.set(false);
    app.setSearchQuery('centro');

    // Regression: selected route could disappear while search mode is active.
    app.routes.set([]);
    app.restorePanelContent();

    expect(app.searchModeActive()).toBe(false);
    expect(app.selectedRouteId()).toBeNull();
    expect(app.panelExpanded()).toBe(false);
  });

  it('should not expand panel when showing search results with empty query', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.panelExpanded.set(false);
    app.showSearchResults();

    expect(app.panelExpanded()).toBe(false);
  });

  it('should provide route stop preview and detect when there are more stops', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    app.stops.set([
      { id: 's1', name: 'Parada 1', description: '', latitude: 1, longitude: 1 },
      { id: 's2', name: 'Parada 2', description: '', latitude: 2, longitude: 2 },
      { id: 's3', name: 'Parada 3', description: '', latitude: 3, longitude: 3 },
      { id: 's4', name: 'Parada 4', description: '', latitude: 4, longitude: 4 },
    ]);

    const route = {
      id: 'route-9',
      name: 'Ruta 9',
      description: 'Demo',
      stopIds: ['s1', 's2', 's3', 's4'],
      etaLabel: '12 min',
      isActive: true,
      pathCoordinates: [],
    };

    const preview = app.getRouteStopsPreview(route, 3);

    expect(preview).toHaveLength(3);
    expect(preview[0].id).toBe('s1');
    expect(app.hasMoreRouteStops(route, 3)).toBe(true);
  });

  it('should parse booleans from textual and numeric values', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    expect(app.readBoolean({ estado: 'activa' }, ['estado'], false)).toBe(true);
    expect(app.readBoolean({ estado: 'inactiva' }, ['estado'], true)).toBe(false);
    expect(app.readBoolean({ activo: 1 }, ['activo'], false)).toBe(true);
    expect(app.readBoolean({ activo: 0 }, ['activo'], true)).toBe(false);
  });

  it('should parse timestamp from date, string and firestore-like object', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
    const baseDate = new Date('2026-01-01T00:00:00.000Z');

    expect(app.readTimestampMs(baseDate)).toBe(baseDate.getTime());
    expect(app.readTimestampMs('2026-01-02T00:00:00.000Z')).toBe(new Date('2026-01-02T00:00:00.000Z').getTime());
    expect(app.readTimestampMs({ seconds: 10, nanoseconds: 500_000_000 })).toBe(10_500);
    expect(app.readTimestampMs({ toDate: () => baseDate })).toBe(baseDate.getTime());
    expect(app.readTimestampMs(undefined)).toBeNull();
  });

  it('should map bus location document and reject invalid coordinates', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    const valid = app.mapBusLocationDocument('bus-1', {
      latitud: '4.10',
      longitud: -76.22,
      speed: '7.2',
      bearing: 120,
      timestamp: { seconds: 1, nanoseconds: 0 },
    });

    const invalid = app.mapBusLocationDocument('bus-2', {
      latitud: 120,
      longitud: -76.22,
    });

    expect(valid).not.toBeNull();
    expect(valid.busId).toBe('bus-1');
    expect(valid.lat).toBe(4.1);
    expect(valid.speed).toBe(7.2);
    expect(invalid).toBeNull();
  });

  it('should map route document from mixed legacy and modern fields', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;

    const route = app.mapRouteDocument('route-legacy', {
      Nombre: 'Ruta Legacy',
      Descripcion: 'Centro',
      Paradas: 's1, s2',
      Activa: 'si',
      ETA: 9,
      Camino: [
        { Latitud: '4.1', Longitud: '-76.1' },
        { lat: 4.2, lng: -76.2 },
      ],
    });

    expect(route.id).toBe('route-legacy');
    expect(route.stopIds).toEqual(['s1', 's2']);
    expect(route.isActive).toBe(true);
    expect(route.etaLabel).toBe('9 min');
    expect(route.pathCoordinates).toHaveLength(2);
  });
});
