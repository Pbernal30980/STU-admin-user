import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import RoutesPageComponent from './routes-page.component';
import { GtuRoutesService } from '../../services/gtu-routes.service';
import { MapRegionService } from '../../services/map-region.service';

describe('RoutesPageComponent', () => {
  const stopsServiceMock = {
    stopsSelected: signal([] as Array<{ id: string; latitude: number; longitude: number }>),
    moveStopSelectedUp: jest.fn(),
    moveStopSelectedDown: jest.fn(),
  };

  const serviceMock = {
    routeToEdit: signal(null),
    routeSelected: signal(null),
    isGeneratingRoute: signal(false),
    currentPathPreview: signal([] as Array<{ lat: number; lng: number }>),
    routes: signal([]),
    stopsService: stopsServiceMock,
    deleteRoute: jest.fn(),
    routeSelectedToEdit: jest.fn(),
    createRoute: jest.fn(),
    generateRoutePath: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    stopsServiceMock.stopsSelected.set([]);
    serviceMock.currentPathPreview.set([]);

    TestBed.configureTestingModule({
      providers: [
        { provide: GtuRoutesService, useValue: serviceMock },
        {
          provide: MapRegionService,
          useValue: {
            initialCenter: () => [3.9333, -76.4833],
            resolveCenter: () => Promise.resolve([3.9333, -76.4833]),
          },
        },
      ],
    });
  });

  it('should delegate list actions to routes and stops services', () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());

    component.onDeleteItem(10);
    component.onEditItem({ id: 'r-1' });
    component.onCreateItem({ name: 'Ruta Test' });
    component.moveStopUp(1);
    component.moveStopDown(0);

    expect(serviceMock.deleteRoute).toHaveBeenCalledWith('10');
    expect(serviceMock.routeSelectedToEdit).toHaveBeenCalledWith({ id: 'r-1' });
    expect(serviceMock.createRoute).toHaveBeenCalledWith({ name: 'Ruta Test' });
    expect(stopsServiceMock.moveStopSelectedUp).toHaveBeenCalledWith(1);
    expect(stopsServiceMock.moveStopSelectedDown).toHaveBeenCalledWith(0);
  });

  it('should set validation message when trying to generate route with less than two stops', async () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());
    stopsServiceMock.stopsSelected.set([{ id: 's-1', latitude: 4.1, longitude: -76.1 }]);

    await component.onGenerateRoute();

    expect(component.generationMessage()).toBe('Selecciona al menos dos paradas válidas antes de generar el recorrido.');
    expect(serviceMock.generateRoutePath).not.toHaveBeenCalled();
  });

  it('should set success message after generating route', async () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());
    stopsServiceMock.stopsSelected.set([
      { id: 's-1', latitude: 4.1, longitude: -76.1 },
      { id: 's-2', latitude: 4.2, longitude: -76.2 },
    ]);
    serviceMock.generateRoutePath.mockResolvedValue({
      pathMeta: { distanceMeters: 1534.4 },
    });

    await component.onGenerateRoute();

    expect(serviceMock.generateRoutePath).toHaveBeenCalled();
    expect(component.generationMessage()).toContain('Recorrido generado correctamente. Distancia: 1534 m.');
  });

  it('should set error message when route generation fails', async () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());
    stopsServiceMock.stopsSelected.set([
      { id: 's-1', latitude: 4.1, longitude: -76.1 },
      { id: 's-2', latitude: 4.2, longitude: -76.2 },
    ]);
    serviceMock.generateRoutePath.mockRejectedValue(new Error('OSRM fuera de servicio'));

    await component.onGenerateRoute();

    expect(component.generationMessage()).toBe('OSRM fuera de servicio');
  });

  it('should use selected route path when no preview exists', () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());
    serviceMock.currentPathPreview.set([]);
    serviceMock.routeSelected.set({
      id: 'route-1',
      pathCoordinates: [
        { lat: 4.3, lng: -76.3 },
        { lat: 4.31, lng: -76.31 },
      ],
    });

    expect(component.currentMapPath()).toEqual([
      { lat: 4.3, lng: -76.3 },
      { lat: 4.31, lng: -76.31 },
    ]);
  });

  it('should expose status label according to route status', () => {
    const component = TestBed.runInInjectionContext(() => new RoutesPageComponent());

    serviceMock.routeToEdit.set({ status: 'error' });
    expect(component.routeStatusLabel()).toBe('Error');

    serviceMock.currentPathPreview.set([{ lat: 4.1, lng: -76.1 }]);
    expect(component.routeStatusLabel()).toBe('Lista');
  });
});
