import { TestBed } from '@angular/core/testing';
import { SideMenuComponent } from './side-menu.component';
import { LayoutService } from '../../services/layout.service';

describe('SideMenuComponent', () => {
  it('should create side menu component instance', () => {
    const component = TestBed.runInInjectionContext(() => new SideMenuComponent());

    expect(component).toBeTruthy();
  });

  it('should open and close the slide-out menu', () => {
    const layout = TestBed.inject(LayoutService);

    expect(layout.menuOpen()).toBe(false);
    layout.toggleMenu();
    expect(layout.menuOpen()).toBe(true);
    layout.closeMenu();
    expect(layout.menuOpen()).toBe(false);
  });
});
