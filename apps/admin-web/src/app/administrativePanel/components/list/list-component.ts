import { Component,input, output, signal } from "@angular/core";
import { Bus, Routes, Stops, User } from "../../interfaces/models.interface";
import { ConfirmModalComponent } from "../confirm-modal/confirm-modal.component";
import { CommonModule } from "@angular/common";
import { FiltersComponent } from "../filters/filters.component";
import { InfoModalComponent } from "../infoModal/infoModal.component";


@Component({
  selector: 'app-toList',
  templateUrl: './list-component.html',
  imports: [ConfirmModalComponent, CommonModule, FiltersComponent, InfoModalComponent],
})
export class ToLisComponent {
  reportsOpen = false;
  openForm = output<void>();
  itemToEdit = output<Stops | Routes | User | Bus>();
  itemSelected = output<Stops | Routes | User | Bus>();
  deleteItem = output<string | number>();
  currentRole = localStorage.getItem('userRole');
  currentUserEmail = localStorage.getItem('userName');
  buttonName = input.required<string>();
  titlePage = input.required<string>();
  list = input.required<any>();
  selectedItemId = input<string | null>(null);
  showInfoModal = signal(false);

  isEdit = signal(false);
  showModal = signal(false);
  itemChosen = signal<null | Stops | Routes | User | Bus>(null);

  filter = input<boolean>(false);
  selectedFilters = signal<string[]>([]);

  filteredList() {
    if (this.selectedFilters().length === 0) return this.list();

    return this.list().filter((item: any) =>
      this.selectedFilters().includes(item.role.toUpperCase())
    );
  }

  onFilterChange(filters: string[]) {
    this.selectedFilters.set(filters);
  }

  goToForm() {
    this.openForm.emit();
  }

  objectKeys(obj: any): string[] {
    return Object.keys(obj);
  }

  openModal(item: Stops | Routes | User | Bus) {
    this.itemChosen.set(item);
    this.showModal.set(true);
  }

  selectItem(item: Stops | Routes | User | Bus) {
    if (this.titlePage() === 'Lista de Rutas') {
      this.itemSelected.emit(item);
    }
  }

  isSelectedItem(item: Stops | Routes | User | Bus): boolean {
    return this.selectedItemId() === item.id;
  }

  isLastAdministrator(item: Stops | Routes | User | Bus): boolean {
    if (!('role' in item) || item.role !== 'ADMIN') {
      return false;
    }

    return this.list().filter((user: User) => user.role === 'ADMIN').length <= 1;
  }

  openInfoModal(item: Stops | Routes | User | Bus) {
    this.itemChosen.set(item);
    this.showInfoModal.set(true);
  }

  itemLabel(item: Stops | Routes | User | Bus | null | undefined): string {
    if (!item) {
      return '';
    }

    if ('name' in item && typeof item.name === 'string') {
      return item.name;
    }

    if ('plate' in item && typeof item.plate === 'string') {
      return item.plate;
    }

    return item.id?.toString() ?? '';
  }

  closeModal() {
    this.showModal.set(false);
    this.showInfoModal.set(false);
    this.itemChosen.set(null);
  }

  deleteItemList() {
    const id = this.itemChosen()?.id;
    if (id !== undefined && id !== null) {
      this.deleteItem.emit(id);
    }
  }

  editItemList() {
    this.goToForm();
    this.itemToEdit.emit(this.itemChosen()!);

  }

  confirmModal() {
      this.isEdit() ? this.editItemList()
      :     this.deleteItemList();
    this.showModal.set(false);
    this.itemChosen.set(null);

  }
}
