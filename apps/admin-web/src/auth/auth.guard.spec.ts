import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Auth } from '@angular/fire/auth';
import { of } from 'rxjs';
import { adminGuard } from './auth.guard';
import { environment } from '../environments/environment';
import { GtuAuthService } from '../app/administrativePanel/services/gtu-auth.service';

const mockAuthState = jest.fn();

jest.mock('@angular/fire/auth', () => ({
  Auth: class {},
  authState: (...args: unknown[]) => mockAuthState(...args),
}));

jest.mock('../app/administrativePanel/services/gtu-auth.service', () => ({
  GtuAuthService: class {},
}));

describe('adminGuard', () => {
  const loginTree = { url: '/login' };
  const createUrlTree = jest.fn(() => loginTree);
  const isAdmin = jest.fn();
  const originalAuthBypass = environment.authBypass;

  const runGuard = () =>
    TestBed.runInInjectionContext(() => adminGuard({} as never, {} as never)) as Promise<unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { createUrlTree } },
        { provide: Auth, useValue: {} },
        { provide: GtuAuthService, useValue: { isAdmin } },
      ],
    });
  });

  afterEach(() => {
    environment.authBypass = originalAuthBypass;
  });

  it('permite el acceso en modo bypass de desarrollo', async () => {
    environment.authBypass = true;
    await expect(runGuard()).resolves.toBe(true);
  });

  it('redirige al login si no hay sesión', async () => {
    environment.authBypass = false;
    mockAuthState.mockReturnValue(of(null));

    await expect(runGuard()).resolves.toBe(loginTree);
    expect(createUrlTree).toHaveBeenCalledWith(['/login']);
  });

  it('redirige al login si la sesión no es de administrador (p. ej. un conductor)', async () => {
    environment.authBypass = false;
    mockAuthState.mockReturnValue(of({ uid: 'driver-1' }));
    isAdmin.mockResolvedValue(false);

    await expect(runGuard()).resolves.toBe(loginTree);
  });

  it('permite el acceso a un administrador', async () => {
    environment.authBypass = false;
    mockAuthState.mockReturnValue(of({ uid: 'admin-1' }));
    isAdmin.mockResolvedValue(true);

    await expect(runGuard()).resolves.toBe(true);
  });
});
