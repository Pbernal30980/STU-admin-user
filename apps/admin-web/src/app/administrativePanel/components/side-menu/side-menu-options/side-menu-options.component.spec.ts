import { SideMenuOptionsComponent } from './side-menu-options.component';

describe('SideMenuOptionsComponent', () => {
  it('should expose expected menu options for dashboard navigation', () => {
    const component = new SideMenuOptionsComponent();

    expect(component.menuOptions.map((item) => item.route)).toEqual([
      '/dashboard/home',
      '/dashboard/routes',
      '/dashboard/stops',
      '/dashboard/neighborhoods',
      '/dashboard/users',
      '/dashboard/buses',
      '/dashboard/assign-driver',
    ]);
  });

  it('should keep every menu option with icon and label', () => {
    const component = new SideMenuOptionsComponent();

    component.menuOptions.forEach((item) => {
      expect(item.label).toBeTruthy();
      expect(item.icon).toContain('fa-');
      expect(item.route.startsWith('/dashboard/')).toBe(true);
    });
  });
});
