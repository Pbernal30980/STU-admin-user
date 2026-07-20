import { Component, inject, input, output } from '@angular/core';
import { GtuNeighborhoodsService } from '../../../services/gtu-neighborhoods.service';
import { Bus, Routes, User } from '../../../interfaces/models.interface';

@Component({
  selector: 'app-selected-item-route-or-driver',
  imports: [],
  templateUrl: './selected-item-route-or-driver.component.html',
})
export class SelectedItemRouteOrDriverComponent {
  clear = output<void>();
  list = input.required<Routes[] | User[] | Bus[]>();
  title = input.required<string>();
  add = output<any>();
  selected = input<string>();
  isDropdownOpen = false;

  toggleDropdown() {
    this.isDropdownOpen = !this.isDropdownOpen;
  }

  selectItem(item: Routes | User | Bus) {
    this.add.emit(item);
    this.isDropdownOpen = false;
  }

  itemLabel(item: Routes | User | Bus): string {
    if ('name' in item && typeof item.name === 'string') {
      return item.name;
    }

    if ('plate' in item && typeof item.plate === 'string') {
      return item.plate;
    }

    return item.id?.toString() ?? '';
  }

  ngOnDestroy() {
    this.clear.emit();
  }
}
