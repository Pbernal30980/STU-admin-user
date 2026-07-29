import { HeaderComponent } from './header.component';
import { TestBed } from '@angular/core/testing';

describe('HeaderComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({
        matches: false,
        media: '(prefers-color-scheme: dark)',
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  it('should initialize in dark mode when html already has dark class', () => {
    document.documentElement.classList.add('dark');

    const component = TestBed.runInInjectionContext(() => new HeaderComponent());

    expect(component.isDarkMode).toBe(true);
  });

  it('should toggle theme to dark and persist setting', () => {
    const component = TestBed.runInInjectionContext(() => new HeaderComponent());

    component.toggleTheme();

    expect(component.isDarkMode).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('should toggle theme back to light and persist setting', () => {
    const component = TestBed.runInInjectionContext(() => new HeaderComponent());
    component.toggleTheme();

    component.toggleTheme();

    expect(component.isDarkMode).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
  });
});
