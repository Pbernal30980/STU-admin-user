import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  Firestore,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  updateDoc,
} from '@angular/fire/firestore';
import { GtuNeighborhoodsService } from './gtu-neighborhoods.service';
import { GtuNotificationService } from './gtu-notification.service';
import { GtuRoutesService } from './gtu-routes.service';
import { GtuStopsService } from './gtu-stops.service';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(() => 'routes-collection-ref'),
  addDoc: jest.fn(),
  deleteDoc: jest.fn(),
  doc: jest.fn((_firestore: unknown, path: string) => ({ path })),
  updateDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

describe('GtuRoutesService', () => {
  const mockNeighborhoodsService = {
    neighborhoodsSelected: signal([{ id: 'n-1', name: 'Centro' }]),
    neighborhoods: signal([{ id: 'n-1', name: 'Centro' }]),
  };

  const mockStopsService = {
    stopsSelected: signal([
      {
        id: 's-1',
        name: 'Parada 1',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.1,
        longitude: -76.1,
      },
      {
        id: 's-2',
        name: 'Parada 2',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.2,
        longitude: -76.2,
      },
    ]),
    stops: signal([
      {
        id: 's-1',
        name: 'Parada 1',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.1,
        longitude: -76.1,
      },
      {
        id: 's-2',
        name: 'Parada 2',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.2,
        longitude: -76.2,
      },
    ]),
    setStopsSelected: jest.fn(),
  };

  const mockNotificationService = {
    logChange: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    mockNeighborhoodsService.neighborhoodsSelected.set([{ id: 'n-1', name: 'Centro' }]);
    mockNeighborhoodsService.neighborhoods.set([{ id: 'n-1', name: 'Centro' }]);
    mockStopsService.stopsSelected.set([
      {
        id: 's-1',
        name: 'Parada 1',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.1,
        longitude: -76.1,
      },
      {
        id: 's-2',
        name: 'Parada 2',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.2,
        longitude: -76.2,
      },
    ]);
    mockStopsService.stops.set([
      {
        id: 's-1',
        name: 'Parada 1',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.1,
        longitude: -76.1,
      },
      {
        id: 's-2',
        name: 'Parada 2',
        description: '',
        neighborhoodId: 'n-1',
        latitude: 4.2,
        longitude: -76.2,
      },
    ]);

    (onSnapshot as jest.Mock).mockImplementation((_, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      next({ docs: [] });
      return () => undefined;
    });

    TestBed.configureTestingModule({
      providers: [
        GtuRoutesService,
        { provide: Firestore, useValue: {} },
        { provide: GtuNeighborhoodsService, useValue: mockNeighborhoodsService },
        { provide: GtuStopsService, useValue: mockStopsService },
        { provide: GtuNotificationService, useValue: mockNotificationService },
      ],
    });
  });

  it('should map form values to route model with selected neighborhoods and stops', () => {
    const service = TestBed.inject(GtuRoutesService);

    const mapped = service.mapRecordFormToRoute({
      name: 'Ruta Azul',
      description: 'Centro - Norte',
      startTime: '06:00',
      endTime: '20:00',
    });

    expect(mapped.name).toBe('Ruta Azul');
    expect(mapped.neighborhoodIds).toEqual(['n-1']);
    expect(mapped.stopIdsOrdered).toEqual(['s-1', 's-2']);
    expect(mapped.status).toBe('draft');
  });

  it('should create route and clear editor state', async () => {
    const service = TestBed.inject(GtuRoutesService);
    service.currentPathPreview.set([
      { lat: 4.1, lng: -76.1 },
      { lat: 4.2, lng: -76.2 },
    ]);
    service.currentPathMeta.set({
      provider: 'osrm',
      profile: 'driving',
      generatedAt: '2026-01-01T00:00:00.000Z',
      distanceMeters: 1200,
      durationSeconds: 480,
      sourceStopIds: ['s-1', 's-2'],
      sourceVersion: 1,
      errorMessage: null,
    });
    (addDoc as jest.Mock).mockResolvedValue({ id: 'route-1' });

    await service.createRoute({
      name: 'Ruta Azul',
      description: 'Centro - Norte',
      startTime: '06:00',
      endTime: '20:00',
    });

    expect(addDoc).toHaveBeenCalled();
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('CREATE', 'Se creó la ruta "Ruta Azul"');
    expect(service.routeToEdit()).toBeNull();
    expect(mockNeighborhoodsService.neighborhoodsSelected()).toEqual([]);
    expect(mockStopsService.stopsSelected()).toEqual([]);
    expect(service.currentPathPreview()).toEqual([]);
  });

  it('should edit route when routeToEdit has id', async () => {
    const service = TestBed.inject(GtuRoutesService);
    service.routeToEdit.set({
      id: 'route-99',
      name: 'Ruta Vieja',
      description: 'Vieja',
      startTime: '06:00',
      endTime: '18:00',
      neighborhoodIds: ['n-1'],
      stopIdsOrdered: ['s-1', 's-2'],
      pathCoordinates: [{ lat: 4.1, lng: -76.1 }],
      pathMeta: {
        provider: 'osrm',
        profile: 'driving',
        generatedAt: '2026-01-01T00:00:00.000Z',
        distanceMeters: 1000,
        durationSeconds: 420,
        sourceStopIds: ['s-1', 's-2'],
        sourceVersion: 1,
        errorMessage: null,
      },
      status: 'ready',
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      neighborhoods: ['n-1'],
      stops: ['s-1', 's-2'],
    });
    service.currentPathPreview.set([
      { lat: 4.1, lng: -76.1 },
      { lat: 4.2, lng: -76.2 },
    ]);
    service.currentPathMeta.set({
      provider: 'osrm',
      profile: 'driving',
      generatedAt: '2026-01-01T00:00:00.000Z',
      distanceMeters: 1200,
      durationSeconds: 480,
      sourceStopIds: ['s-1', 's-2'],
      sourceVersion: 1,
      errorMessage: null,
    });
    (updateDoc as jest.Mock).mockResolvedValue(undefined);

    await service.editRoute({
      name: 'Ruta Nueva',
      description: 'Centro - Norte',
      startTime: '06:00',
      endTime: '20:00',
    });

    expect(doc).toHaveBeenCalledWith({}, 'Rutas/route-99');
    expect(updateDoc).toHaveBeenCalled();
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('EDIT', 'Se actualizó la ruta "Ruta Nueva"');
  });

  it('should delete route by id and log deletion', async () => {
    const service = TestBed.inject(GtuRoutesService);
    service.routes.set([
      {
        id: 'route-1',
        name: 'Ruta Azul',
        description: '',
        startTime: '06:00',
        endTime: '20:00',
        neighborhoodIds: ['n-1'],
        stopIdsOrdered: ['s-1', 's-2'],
        pathCoordinates: [],
        pathMeta: null,
        status: 'draft',
        isActive: true,
        neighborhoods: ['n-1'],
        stops: ['s-1', 's-2'],
      },
    ]);
    (deleteDoc as jest.Mock).mockResolvedValue(undefined);

    await service.deleteRoute('route-1');

    expect(doc).toHaveBeenCalledWith({}, 'Rutas/route-1');
    expect(deleteDoc).toHaveBeenCalledWith({ path: 'Rutas/route-1' });
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('DELETE', 'Se eliminó la ruta "Ruta Azul"');
  });
});
