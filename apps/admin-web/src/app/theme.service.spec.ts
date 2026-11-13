import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemeService } from './theme.service';

describe('ThemeService', () => {
  let systemDark = false;
  let systemListener: (() => void) | null = null;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    systemDark = false;
    systemListener = null;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation(() => ({
        get matches() {
          return systemDark;
        },
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_: string, listener: () => void) => (systemListener = listener),
        removeEventListener: jest.fn(),
      })),
    });
    TestBed.resetTestingModule();
  });

  const create = () => TestBed.inject(ThemeService);
  const htmlIsDark = () => document.documentElement.classList.contains('dark');

  it('sigue el modo oscuro del navegador por defecto', () => {
    systemDark = true;
    const service = create();

    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('sigue el modo claro del navegador por defecto', () => {
    const service = create();

    expect(service.isDark()).toBe(false);
    expect(htmlIsDark()).toBe(false);
  });

  it('la elección del usuario tiene prioridad sobre el navegador', () => {
    systemDark = true;
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    const service = create();

    expect(service.isDark()).toBe(false);
    expect(htmlIsDark()).toBe(false);
  });

  it('guarda la elección cuando difiere del navegador y la borra al volver al tema del sistema', () => {
    const service = create();

    service.toggle();
    expect(service.isDark()).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    service.toggle();
    expect(service.isDark()).toBe(false);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('cambia en vivo cuando el navegador cambia de modo y el usuario no ha elegido', () => {
    const service = create();

    systemDark = true;
    systemListener?.();

    expect(service.isDark()).toBe(true);
    expect(htmlIsDark()).toBe(true);
  });

  it('no cambia con el navegador si el usuario ya eligió', () => {
    const service = create();
    service.toggle(); // elige oscuro (el sistema está en claro)

    systemDark = false;
    systemListener?.();

    expect(service.isDark()).toBe(true);
  });

  it('se ajusta al volver a la ventana si el sistema cambió y no se notificó', () => {
    const service = create();

    systemDark = true;
    window.dispatchEvent(new Event('focus'));

    expect(service.isDark()).toBe(true);
  });
});
