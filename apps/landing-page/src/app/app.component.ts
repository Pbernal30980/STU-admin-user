import { Component, signal } from '@angular/core';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  protected readonly theme = signal<'light' | 'dark'>('light');
  protected readonly currentYear = new Date().getFullYear();

  constructor() {
    this.hydrateTheme();
  }

  protected navigateToUserWeb(): void {
    window.location.href = environment.urls.userWeb;
  }

  protected navigateToAdminWeb(): void {
    window.location.href = environment.urls.adminWeb;
  }

  protected toggleTheme(): void {
    const nextTheme = this.theme() === 'dark' ? 'light' : 'dark';
    this.applyTheme(nextTheme);
  }

  private hydrateTheme(): void {
    const storedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    const initialTheme = storedTheme === 'dark' || (!storedTheme && prefersDark) ? 'dark' : 'light';
    this.applyTheme(initialTheme);
  }

  private applyTheme(theme: 'light' | 'dark'): void {
    this.theme.set(theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }

  protected isDarkTheme(): boolean {
    return this.theme() === 'dark';
  }
}
