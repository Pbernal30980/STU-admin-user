import { Component, computed, effect, inject, signal } from '@angular/core';
import { HeaderComponent } from '../../components/header/header.component';
import { ShowFormComponent } from '../../../shared/showForm/showForm.component';
import type { Form } from '../../interfaces/models.interface';
import { GtuBusesService } from '../../services/gtu-buses.service';

@Component({
  selector: 'app-buses-page',
  imports: [HeaderComponent, ShowFormComponent],
  templateUrl: './buses-page.component.html',
})
export default class BusesPageComponent {
  service = inject(GtuBusesService);
  valueEditItem = computed(() => this.service.busToEdit());
  isEditing = computed(() => !!this.valueEditItem());

  plateValue = signal('');
  modelValue = signal('');
  capacityValue = signal('');
  isActiveValue = signal('true');

  plateError = signal<string | null>(null);
  modelError = signal<string | null>(null);
  capacityError = signal<string | null>(null);
  isActiveError = signal<string | null>(null);

  constructor() {
    effect(() => {
      const bus = this.valueEditItem();

      if (!bus) {
        return;
      }

      this.plateValue.set(bus.plate);
      this.modelValue.set(bus.model);
      this.capacityValue.set(bus.capacity.toString());
      this.isActiveValue.set(bus.isActive ? 'true' : 'false');
    });
  }

  busesForm = computed<Form[]>(() => {
    const bus = this.valueEditItem();

    return [
      {
        title: 'Placa del bus',
        type: 'text',
        id: 'plate',
        value: this.plateValue,
        error: this.plateError,
        validation: (val: string) => val.trim() === '' ? 'La placa del bus es obligatoria' : null,
      },
      {
        title: 'Modelo',
        type: 'text',
        id: 'model',
        value: this.modelValue,
        error: this.modelError,
        validation: (val: string) => val.trim() === '' ? 'El modelo del bus es obligatorio' : null,
      },
      {
        title: 'Capacidad de pasajeros',
        type: 'number',
        id: 'capacity',
        value: this.capacityValue,
        error: this.capacityError,
        validation: (val: string) => {
          const capacity = Number(val);
          if (!Number.isFinite(capacity)) {
            return 'La capacidad debe ser un número válido';
          }
          if (capacity <= 0) {
            return 'La capacidad debe ser mayor que cero';
          }
          return null;
        },
      },
      {
        title: 'Bus activo',
        type: 'checkbox',
        id: 'isActive',
        value: this.isActiveValue,
        error: this.isActiveError,
      },
    ];
  });

  async createBus(formValues: Record<string, string>) {
    await this.service.createBus(formValues);
    this.resetForm();
  }

  async editBus(formValues: Record<string, string>) {
    await this.service.editBus(formValues);
    this.resetForm();
  }

  resetForm() {
    this.plateValue.set('');
    this.modelValue.set('');
    this.capacityValue.set('');
    this.isActiveValue.set('true');
    this.plateError.set(null);
    this.modelError.set(null);
    this.capacityError.set(null);
    this.isActiveError.set(null);
    this.service.busToEdit.set(null);
  }
}