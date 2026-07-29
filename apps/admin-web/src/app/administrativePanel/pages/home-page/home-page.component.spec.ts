import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import HomePageComponent from './home-page.component';
import { GtuRoutesService } from '../../services/gtu-routes.service';
import { GtuStopsService } from '../../services/gtu-stops.service';
import { GtuUsersService } from '../../services/gtu-users.service';
import { GtuAssignDriverService } from '../../services/gtu-assign-driver.service';

describe('HomePageComponent', () => {
  const routesServiceMock = { routes: signal([{ id: 'r1' }, { id: 'r2' }]) };
  const stopsServiceMock = { stops: signal([{ id: 's1' }]) };
  const usersServiceMock = { users: signal([{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }]) };
  const assignDriverServiceMock = { assignDrivers: signal([{ id: 'a1' }]) };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: GtuRoutesService, useValue: routesServiceMock },
        { provide: GtuStopsService, useValue: stopsServiceMock },
        { provide: GtuUsersService, useValue: usersServiceMock },
        { provide: GtuAssignDriverService, useValue: assignDriverServiceMock },
      ],
    });
  });

  it('should format dashboard totals with leading zeros', () => {
    const component = TestBed.runInInjectionContext(() => new HomePageComponent());

    expect(component.totalRoutes()).toBe('02');
    expect(component.totalStops()).toBe('01');
    expect(component.totalUsers()).toBe('03');
    expect(component.totalAssignments()).toBe('01');
  });

  it('should react to service signal updates', () => {
    const component = TestBed.runInInjectionContext(() => new HomePageComponent());

    routesServiceMock.routes.set([{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }, { id: 'r4' }]);

    expect(component.totalRoutes()).toBe('04');
  });

  it('should not prepend zero when totals are 10 or more', () => {
    const component = TestBed.runInInjectionContext(() => new HomePageComponent());

    usersServiceMock.users.set(Array.from({ length: 12 }, (_, index) => ({ id: `u-${index}` })));

    expect(component.totalUsers()).toBe('12');
  });
});
