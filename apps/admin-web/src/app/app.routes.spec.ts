import { appRoutes } from './app.routes';
import { environment } from '../environments/environment';
import { adminGuard } from '../auth/auth.guard';

describe('appRoutes', () => {
  const findRoute = (path: string) => appRoutes.find((route) => route.path === path);

  it('should redirect root path based on authBypass config', () => {
    const rootRoute = findRoute('');

    expect(rootRoute).toBeDefined();
    expect(rootRoute?.pathMatch).toBe('full');
    expect(rootRoute?.redirectTo).toBe(environment.authBypass ? 'dashboard/home' : 'login');
  });

  it('should include legacy shortcut redirects to dashboard children', () => {
    const shortcuts: Array<[string, string]> = [
      ['home-page', 'dashboard/home'],
      ['routes-page', 'dashboard/routes'],
      ['stops-page', 'dashboard/stops'],
      ['users-page', 'dashboard/users'],
      ['assign-driver-page', 'dashboard/assign-driver'],
      ['buses-page', 'dashboard/buses'],
      ['neighborhoods-page', 'dashboard/neighborhoods'],
    ];

    shortcuts.forEach(([path, redirectTo]) => {
      const route = findRoute(path);
      expect(route).toBeDefined();
      expect(route?.pathMatch).toBe('full');
      expect(route?.redirectTo).toBe(redirectTo);
    });
  });

  it('should protect dashboard route and define expected children', () => {
    const dashboardRoute = findRoute('dashboard');

    expect(dashboardRoute).toBeDefined();
    expect(dashboardRoute?.canActivate?.length).toBeGreaterThan(0);
    expect(dashboardRoute?.canActivate).toContain(adminGuard);
    expect(dashboardRoute?.children?.map((child) => child.path)).toEqual([
      'home',
      'routes',
      'stops',
      'users',
      'assign-driver',
      'buses',
      'neighborhoods',
      '**',
    ]);
    expect(typeof dashboardRoute?.loadComponent).toBe('function');
  });

  it('should keep login and reset-password as lazy routes', () => {
    const loginRoute = findRoute('login');
    const resetPasswordRoute = findRoute('reset-password');

    expect(loginRoute).toBeDefined();
    expect(resetPasswordRoute).toBeDefined();
    expect(typeof loginRoute?.loadComponent).toBe('function');
    expect(typeof resetPasswordRoute?.loadComponent).toBe('function');
  });

  it('should redirect wildcard route based on authBypass config', () => {
    const wildcardRoute = findRoute('**');

    expect(wildcardRoute).toBeDefined();
    expect(wildcardRoute?.redirectTo).toBe(environment.authBypass ? 'dashboard/home' : 'login');
  });
});
