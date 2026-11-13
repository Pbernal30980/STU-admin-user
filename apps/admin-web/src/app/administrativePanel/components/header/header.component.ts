import { Component, inject, input } from '@angular/core';
import { SearchHeaderComponent } from './searchHeader/search-header.component';
import { NotificationHeaderComponent } from './notificationHeader/notification-header.component';
import { ProfileHeaderComponent } from './profileHeader/profile-header.component';
import { environment } from '../../../../environments/environment';
import { LayoutService } from '../../services/layout.service';
import { ThemeService } from '../../../theme.service';

@Component({
  selector: 'app-header',
  imports: [SearchHeaderComponent, NotificationHeaderComponent, ProfileHeaderComponent],
  templateUrl: './header.component.html',
})
export class HeaderComponent {
  protected readonly layout = inject(LayoutService);
  landingPageUrl = environment.production
    ? '/'
    : environment.appEnv === 'staging'
      ? 'https://staging.stu.com/'
      : 'http://localhost:4200/';
  title = input<string>('GTU Project');
  userName = localStorage.getItem('userName');
  private readonly themeService = inject(ThemeService);

  get isDarkMode(): boolean {
    return this.themeService.isDark();
  }

  toggleTheme(): void {
    this.themeService.toggle();
  }
}
