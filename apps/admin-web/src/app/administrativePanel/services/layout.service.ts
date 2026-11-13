import { Injectable, signal } from '@angular/core';

/** Estado del menú lateral: en pantallas pequeñas se abre como panel deslizable. */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  readonly menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }
}
