import { AfterViewInit, Component, ElementRef, inject, viewChild } from '@angular/core';
import { environment } from '../environments/environment';
import { ThemeService } from './theme.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements AfterViewInit {
  private readonly themeService = inject(ThemeService);
  private readonly previewMap = viewChild<ElementRef<SVGSVGElement>>('previewMap');

  protected readonly currentYear = new Date().getFullYear();
  /** Enlaces reales (no botones): se pueden abrir en otra pestaña y los lectores de pantalla los anuncian como tales. */
  protected readonly userWebUrl = environment.urls.userWeb;
  protected readonly adminWebUrl = environment.urls.adminWeb;

  ngAfterViewInit(): void {
    // La animación del bus usa SMIL, que no respeta "reducir movimiento" por sí sola.
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      this.previewMap()?.nativeElement.pauseAnimations?.();
    }
  }

  protected toggleTheme(): void {
    this.themeService.toggle();
  }

  protected isDarkTheme(): boolean {
    return this.themeService.isDark();
  }
}
