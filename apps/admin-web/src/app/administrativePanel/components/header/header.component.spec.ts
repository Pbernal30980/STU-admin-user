import { HeaderComponent } from './header.component';
import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../../../theme.service';

describe('HeaderComponent', () => {
  const themeService = { isDark: jest.fn(() => false), toggle: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: ThemeService, useValue: themeService }],
    });
  });

  it('should reflect the current theme from ThemeService', () => {
    themeService.isDark.mockReturnValue(true);
    const component = TestBed.runInInjectionContext(() => new HeaderComponent());

    expect(component.isDarkMode).toBe(true);
  });

  it('should delegate theme toggling to ThemeService', () => {
    const component = TestBed.runInInjectionContext(() => new HeaderComponent());

    component.toggleTheme();

    expect(themeService.toggle).toHaveBeenCalledTimes(1);
  });
});
