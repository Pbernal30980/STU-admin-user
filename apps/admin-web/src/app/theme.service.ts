import { DestroyRef, Injectable, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** Clave compartida por landing, user-web y admin-web (mismo dominio en producción). */
export const THEME_STORAGE_KEY = 'stu-theme';

/**
 * Tema de la interfaz:
 *  - Por defecto sigue el modo del navegador/sistema (prefers-color-scheme), también en vivo.
 *  - Si el usuario elige un tema distinto al del sistema, se guarda y tiene prioridad.
 *  - Si vuelve a elegir el mismo tema del sistema, se borra la elección y se vuelve al modo automático.
 *
 * El script en línea de index.html aplica el mismo criterio antes de que cargue Angular
 * (evita el destello de tema incorrecto). Mantener ambos sincronizados.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly media = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

  readonly theme = signal<Theme>(this.resolve());

  constructor() {
    this.apply(this.theme());

    const onSystemChange = () => {
      const system = this.systemTheme();
      if (!this.storedChoice() && this.theme() !== system) {
        this.set(system);
      }
    };
    // Sincroniza la elección entre pestañas y entre las tres webs del mismo dominio.
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        this.set(this.resolve());
      }
    };

    // Respaldo: al volver a la pestaña se revisa de nuevo el modo del sistema, por si el
    // navegador no notificó el cambio mientras estaba en segundo plano.
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        onSystemChange();
      }
    };

    this.media?.addEventListener?.('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onSystemChange);
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      this.media?.removeEventListener?.('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onSystemChange);
      document.removeEventListener('visibilitychange', onVisible);
    });
  }

  isDark(): boolean {
    return this.theme() === 'dark';
  }

  toggle(): void {
    const next: Theme = this.isDark() ? 'light' : 'dark';
    try {
      if (next === this.systemTheme()) {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      }
    } catch {
      // Sin almacenamiento: el cambio aplica solo a esta visita.
    }
    this.set(next);
  }

  private set(theme: Theme): void {
    this.theme.set(theme);
    this.apply(theme);
  }

  private resolve(): Theme {
    return this.storedChoice() ?? this.systemTheme();
  }

  private systemTheme(): Theme {
    return this.media?.matches ? 'dark' : 'light';
  }

  private storedChoice(): Theme | null {
    try {
      const value = localStorage.getItem(THEME_STORAGE_KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  }

  private apply(theme: Theme): void {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
  }
}
