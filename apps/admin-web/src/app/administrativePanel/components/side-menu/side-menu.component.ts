import { Component, inject } from '@angular/core';
import { SideMenuOptionsComponent } from "./side-menu-options/side-menu-options.component";
import { SideMenuHeaderComponent } from "./side-menu-header/side-menu-header.component";
import { LayoutService } from '../../services/layout.service';

@Component({
  selector: 'app-side-menu',
  imports: [SideMenuOptionsComponent, SideMenuHeaderComponent],
  templateUrl: './side-menu.component.html',
})
export class SideMenuComponent {
  protected readonly layout = inject(LayoutService);
}
