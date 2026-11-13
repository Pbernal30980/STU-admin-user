import { Component, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ThemeService } from './theme.service';

@Component({
  imports: [RouterModule],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected title = 'admin-web';
  // Se crea al arrancar para que todas las páginas (también login) sigan el tema del navegador.
  private readonly theme = inject(ThemeService);
}
