import { Component, DestroyRef, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SideMenuComponent } from "../../components/side-menu/side-menu.component";
import { LayoutService } from '../../services/layout.service';

@Component({
  selector: 'app-dashboard',
  imports: [RouterOutlet, SideMenuComponent],
  templateUrl: './dashboard-page.component.html',
})
export default class DashboardComponent {
  private readonly layout = inject(LayoutService);

  constructor() {
    // Al navegar a otra sección se cierra el menú deslizable (pantallas pequeñas).
    inject(Router).events
      .pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.layout.closeMenu());
  }

  @HostListener('document:keydown.escape')
  closeMenuOnEscape(): void {
    this.layout.closeMenu();
  }
}
