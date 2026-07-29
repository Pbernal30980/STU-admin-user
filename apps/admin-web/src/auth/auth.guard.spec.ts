import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { authGuard } from './auth.guard';
import { environment } from '../environments/environment';

describe('authGuard', () => {
  const navigate = jest.fn();
  const originalAuthBypass = environment.authBypass;

  beforeEach(() => {
    localStorage.clear();
    navigate.mockReset();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: { navigate },
        },
      ],
    });
  });

  afterEach(() => {
    environment.authBypass = originalAuthBypass;
  });

  it('should allow access in bypass mode and seed dev session', () => {
    environment.authBypass = true;

    const result = TestBed.runInInjectionContext(() => authGuard());

    expect(result).toBe(true);
    expect(localStorage.getItem('accessToken')).toBe('dev-bypass-token');
    expect(localStorage.getItem('userRole')).toBe('ADMIN');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('should deny access and navigate to login when token is missing', () => {
    environment.authBypass = false;

    const result = TestBed.runInInjectionContext(() => authGuard());

    expect(result).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('should allow access when token exists', () => {
    environment.authBypass = false;
    localStorage.setItem('accessToken', 'token-123');

    const result = TestBed.runInInjectionContext(() => authGuard());

    expect(result).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });
});
