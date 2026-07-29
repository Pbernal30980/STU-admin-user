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
import { GtuStopsService } from './gtu-stops.service';

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(() => 'stops-collection-ref'),
  addDoc: jest.fn(),
  deleteDoc: jest.fn(),
  doc: jest.fn((_firestore: unknown, path: string) => ({ path })),
  updateDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

describe('GtuStopsService', () => {
  const mockNeighborhoodService = {
    neighborhoodSelected: signal({ id: 'n-1', name: 'Centro' }),
    neighborhoodLatitudeSelected: signal(4.1),
    neighborhoodLongitudeSelected: signal(-76.2),
    clearNeighborhoodsSelected: jest.fn(),
    neighborhoods: signal([{ id: 'n-1', name: 'Centro' }]),
    addNeighborhood: jest.fn(),
  };

  const mockNotificationService = {
    logChange: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    (onSnapshot as jest.Mock).mockImplementation((_, next: (snapshot: { docs: Array<{ id: string; data: () => Record<string, unknown> }> }) => void) => {
      next({
        docs: [
          {
            id: 'stop-1',
            data: () => ({
              Nombre: 'Parada Central',
              Descripcion: 'Frente al parque',
              BarrioId: 'n-1',
              Latitud: 4.101,
              Longitud: -76.201,
            }),
          },
        ],
      });
      return () => undefined;
    });

    TestBed.configureTestingModule({
      providers: [
        GtuStopsService,
        { provide: Firestore, useValue: {} },
        { provide: GtuNeighborhoodsService, useValue: mockNeighborhoodService },
        { provide: GtuNotificationService, useValue: mockNotificationService },
      ],
    });
  });

  it('should map realtime stops into signal state', () => {
    const service = TestBed.inject(GtuStopsService);

    expect(service.stops()).toEqual([
      {
        id: 'stop-1',
        name: 'Parada Central',
        description: 'Frente al parque',
        neighborhoodId: 'n-1',
        latitude: 4.101,
        longitude: -76.201,
      },
    ]);
  });

  it('should create a stop and log change', async () => {
    const service = TestBed.inject(GtuStopsService);
    (addDoc as jest.Mock).mockResolvedValue({ id: 'new-stop' });

    await service.createStop({
      name: 'Parada Norte',
      description: 'Cerca al estadio',
      latitude: '4.22',
      longitude: '-76.19',
    });

    expect(addDoc).toHaveBeenCalledWith('stops-collection-ref', {
      Nombre: 'Parada Norte',
      Descripcion: 'Cerca al estadio',
      BarrioId: 'n-1',
      Latitud: 4.22,
      Longitud: -76.19,
    });
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('CREATE', 'Se creó la parada "Parada Norte"');
    expect(mockNeighborhoodService.clearNeighborhoodsSelected).toHaveBeenCalled();
  });

  it('should not update when stopToEdit has no id', async () => {
    const service = TestBed.inject(GtuStopsService);
    service.stopToEdit.set(null);

    await service.editStop({
      name: 'Parada Norte',
      description: 'Editada',
      latitude: '4.22',
      longitude: '-76.19',
    });

    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('should delete stop by id and write notification', async () => {
    const service = TestBed.inject(GtuStopsService);
    service.stops.set([
      {
        id: 'stop-1',
        name: 'Parada Central',
        description: 'Frente al parque',
        neighborhoodId: 'n-1',
        latitude: 4.101,
        longitude: -76.201,
      },
    ]);
    (deleteDoc as jest.Mock).mockResolvedValue(undefined);

    await service.deleteStop('stop-1');

    expect(doc).toHaveBeenCalledWith({}, 'Paradas/stop-1');
    expect(deleteDoc).toHaveBeenCalledWith({ path: 'Paradas/stop-1' });
    expect(mockNotificationService.logChange).toHaveBeenCalledWith('DELETE', 'Se eliminó la parada "Parada Central"');
  });
});
