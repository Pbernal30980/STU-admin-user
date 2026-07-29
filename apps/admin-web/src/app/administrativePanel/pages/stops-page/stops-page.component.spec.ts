import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import StopsPageComponent from './stops-page.component';
import { GtuStopsService } from '../../services/gtu-stops.service';

describe('StopsPageComponent', () => {
  const serviceMock = {
    stopToEdit: signal(null),
    deleteStop: jest.fn(),
    stopSelectedToEdit: jest.fn(),
    createStop: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    TestBed.configureTestingModule({
      providers: [{ provide: GtuStopsService, useValue: serviceMock }],
    });
  });

  it('should delegate CRUD actions to stops service', () => {
    const component = TestBed.runInInjectionContext(() => new StopsPageComponent());

    component.onDeleteItem(25);
    component.onEditItem({ id: 's-1' });
    component.onCreateItem({ name: 'Parada Norte' });

    expect(serviceMock.deleteStop).toHaveBeenCalledWith('25');
    expect(serviceMock.stopSelectedToEdit).toHaveBeenCalledWith({ id: 's-1' });
    expect(serviceMock.createStop).toHaveBeenCalledWith({ name: 'Parada Norte' });
  });

  it('should update latitude and longitude form fields from map selection', () => {
    const component = TestBed.runInInjectionContext(() => new StopsPageComponent());

    component.onLatitudSeleccionada(4.12345);
    component.onLongitudSeleccionada(-76.54321);

    const form = component.stopsForm();
    const latField = form.find((item) => item.id === 'latitude');
    const lngField = form.find((item) => item.id === 'longitude');

    expect(latField?.value()).toBe('4.12345');
    expect(lngField?.value()).toBe('-76.54321');
  });

  it('should toggle editing mode from stopToEdit signal', () => {
    const component = TestBed.runInInjectionContext(() => new StopsPageComponent());

    expect(component.isEditing()).toBe(false);

    serviceMock.stopToEdit.set({
      id: 's-9',
      name: 'Parada Edit',
      description: 'edit',
      neighborhoodId: 'n-1',
      latitude: 4.5,
      longitude: -76.5,
    });

    expect(component.isEditing()).toBe(true);
  });
});
