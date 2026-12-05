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

  describe('vista inicial del mapa', () => {
    const calimaRoute = {
      id: 'route-1',
      name: 'Comfandi',
      description: '',
      stopIds: [],
      etaLabel: '',
      isActive: true,
      pathCoordinates: [
        { lat: 3.9317, lng: -76.4847 },
        { lat: 3.8802, lng: -76.5388 },
      ],
    };

    const createApp = () => {
      const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
      const map = { setView: jest.fn(), fitBounds: jest.fn() };
      app.map = map;
      app.getMapFitBoundsOptions = () => ({});
      app.routes.set([calimaRoute]);
      app.loading.set(false);
      return { app, map };
    };

    it('espera a que lleguen las paradas antes de encuadrar', () => {
      const { app, map } = createApp();
      app.stopsLoaded.set(false);

      app.applyInitialMapView();

      expect(map.fitBounds).not.toHaveBeenCalled();
      expect(map.setView).not.toHaveBeenCalled();
      expect(app.shouldAutoFitMap).toBe(true);
    });

    it('encuadra la zona de las rutas cuando no se conoce la ubicación del pasajero', () => {
      const { app, map } = createApp();
      app.stopsLoaded.set(true);

      app.applyInitialMapView();

      expect(map.fitBounds).toHaveBeenCalledTimes(1);
      const bounds = map.fitBounds.mock.calls[0][0];
      expect(bounds.getSouth()).toBeCloseTo(3.8802);
      expect(bounds.getNorth()).toBeCloseTo(3.9317);
      expect(app.shouldAutoFitMap).toBe(false);
    });

    it('centra en el pasajero si está cerca de las rutas', () => {
      const { app, map } = createApp();
      app.stopsLoaded.set(true);
      app.userLocation.set({ lat: 3.92, lng: -76.5, accuracy: 20 });

      app.applyInitialMapView();

      expect(map.setView).toHaveBeenCalledWith([3.92, -76.5], 15);
      expect(map.fitBounds).not.toHaveBeenCalled();
    });

    it('muestra la zona de las rutas si el pasajero está lejos de ellas', () => {
      const { app, map } = createApp();
      app.stopsLoaded.set(true);
      app.userLocation.set({ lat: 4.65, lng: -74.05, accuracy: 20 });

      app.applyInitialMapView();

      expect(map.fitBounds).toHaveBeenCalledTimes(1);
      expect(map.setView).not.toHaveBeenCalled();
    });

    it('si la ubicación llega después de encuadrar, centra en el pasajero solo si está cerca', () => {
      const { app, map } = createApp();
      app.stopsLoaded.set(true);
      app.applyInitialMapView();

      app.centerOnInitialUserLocation({ lat: 3.92, lng: -76.5, accuracy: 20 });
      expect(map.setView).toHaveBeenCalledWith([3.92, -76.5], 15);

      const lejos = createApp();
      lejos.app.stopsLoaded.set(true);
      lejos.app.applyInitialMapView();
      lejos.app.centerOnInitialUserLocation({ lat: 4.65, lng: -74.05, accuracy: 20 });
      expect(lejos.map.setView).not.toHaveBeenCalled();
    });
  });

  it('should not recenter the map after the visitor has moved it', () => {
    const app = TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
    const setView = jest.fn();
    app.map = { setView };
    app.shouldAutoFitMap = false; // la vista inicial ya se aplicó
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

  describe('aviso "Desliza hacia abajo para contraer"', () => {
    afterEach(() => jest.useRealTimers());

    const createApp = () => {
      jest.useFakeTimers();
      return TestBed.runInInjectionContext(() => new App()) as unknown as Record<string, any>;
    };

    it('aparece con tambaleo al abrir el panel y se oculta solo', () => {
      const app = createApp();

      app.panelExpanded.set(true);
      TestBed.flushEffects();
      expect(app.sheetHintVisible()).toBe(true);
      expect(app.sheetHintWobble()).toBe(true);

      jest.advanceTimersByTime(3100);
      expect(app.sheetHintVisible()).toBe(false);
    });

    it('reaparece al mantener presionado el tirador y se oculta al soltar sin contraer', () => {
      const app = createApp();
      app.panelExpanded.set(true);
      TestBed.flushEffects();
      jest.advanceTimersByTime(3100);
      expect(app.sheetHintVisible()).toBe(false);

      app.bottomSheet = () => ({ nativeElement: document.createElement('section') });
      const target = { setPointerCapture: jest.fn() };
      app.beginPanelDrag({ clientY: 100, pointerId: 1, currentTarget: target, preventDefault: jest.fn() });
      expect(app.sheetHintVisible()).toBe(true);
      expect(app.sheetHintWobble()).toBe(false);

      jest.advanceTimersByTime(5000); // mientras se mantiene presionado no se oculta
      expect(app.sheetHintVisible()).toBe(true);

      // Soltar tras moverlo un poco hacia arriba: el panel sigue abierto
      app.updatePanelDrag({ clientY: 80, preventDefault: jest.fn() });
      app.endPanelDrag({ clientY: 80, preventDefault: jest.fn() });
      TestBed.flushEffects();
      expect(app.panelExpanded()).toBe(true);
      jest.advanceTimersByTime(800);
      expect(app.sheetHintVisible()).toBe(false);
    });

    it('con el panel contraído, al presionar el tirador indica deslizar hacia arriba', () => {
      const app = createApp();
      app.bottomSheet = () => ({ nativeElement: document.createElement('section') });
      app.getPanelCollapsedOffset = () => 300; // jsdom no calcula alturas
      const target = { setPointerCapture: jest.fn() };

      app.beginPanelDrag({ clientY: 500, pointerId: 1, currentTarget: target, preventDefault: jest.fn() });
      expect(app.panelExpanded()).toBe(false);
      expect(app.sheetHintVisible()).toBe(true);
      expect(app.sheetHintDirection()).toBe('up');

      // Soltar sin llegar a desplegarlo: el aviso se oculta tras un momento.
      app.updatePanelDrag({ clientY: 490, preventDefault: jest.fn() });
      app.endPanelDrag({ clientY: 490, preventDefault: jest.fn() });
      TestBed.flushEffects();
      jest.advanceTimersByTime(800);
      expect(app.sheetHintVisible()).toBe(false);
    });

    it('al desplegar con un toque cambia al aviso de contraer', () => {
      const app = createApp();
      app.bottomSheet = () => ({ nativeElement: document.createElement('section') });
      const target = { setPointerCapture: jest.fn() };

      app.beginPanelDrag({ clientY: 500, pointerId: 1, currentTarget: target, preventDefault: jest.fn() });
      app.endPanelDrag({ clientY: 500, preventDefault: jest.fn() });
      TestBed.flushEffects();

      expect(app.panelExpanded()).toBe(true);
      expect(app.sheetHintDirection()).toBe('down');
      expect(app.sheetHintWobble()).toBe(true);
      jest.advanceTimersByTime(3100);
      expect(app.sheetHintVisible()).toBe(false);
    });

    it('se oculta al contraer el panel', () => {
      const app = createApp();
      app.panelExpanded.set(true);
      TestBed.flushEffects();

      app.panelExpanded.set(false);
      TestBed.flushEffects();
      expect(app.sheetHintVisible()).toBe(false);
    });
  });
});
