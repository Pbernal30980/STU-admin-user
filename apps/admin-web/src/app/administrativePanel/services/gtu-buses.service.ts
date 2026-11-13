import { Injectable, inject, signal, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Firestore, addDoc, collection, deleteDoc, doc, onSnapshot, updateDoc } from '@angular/fire/firestore';
import { Bus } from '../interfaces/models.interface';
import { GtuNotificationService } from './gtu-notification.service';

@Injectable({ providedIn: 'root' })
export class GtuBusesService {
  private readonly injector = inject(EnvironmentInjector);

  /** Ejecuta una llamada de AngularFire dentro del contexto de inyección (evita advertencias de zona). */
  private inFirebaseContext<T>(call: () => T): T {
    return runInInjectionContext(this.injector, call);
  }

  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private busesCollection = collection(this.firestore, 'Buses');

  buses = signal<Bus[]>([]);
  busToEdit = signal<Bus | null>(null);
  busSelected = signal<Bus | null>(null);

  constructor() {
    this.loadBuses();
  }

  private readBoolean(data: Record<string, unknown>, keys: string[], defaultValue = true): boolean {
    for (const key of keys) {
      const value = data[key];

      if (typeof value === 'boolean') {
        return value;
      }

      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();

        if (['true', '1', 'si', 'sí', 'activo', 'activa', 'active', 'on'].includes(normalized)) {
          return true;
        }

        if (['false', '0', 'inactivo', 'inactiva', 'inactive', 'off'].includes(normalized)) {
          return false;
        }
      }
    }

    return defaultValue;
  }

  private readNumber(data: Record<string, unknown>, keys: string[], defaultValue = 0): number {
    for (const key of keys) {
      const value = data[key];

      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }

      if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
    }

    return defaultValue;
  }

  mapRecordFormToBus(formValues: Record<string, string>): Bus {
    return {
      id: this.busToEdit()?.id || '',
      plate: formValues['plate'].trim(),
      model: formValues['model'].trim(),
      capacity: Number(formValues['capacity'] || '0'),
      isActive: formValues['isActive'] === 'true',
    };
  }

  loadBuses() {
    onSnapshot(this.busesCollection, (snapshot) => {
      const mappedBuses: Bus[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const plate = String(data['plate'] ?? data['Placa'] ?? 'Sin placa');

        return {
          id: docSnap.id,
          plate,
          model: String(data['model'] ?? data['Modelo'] ?? ''),
          capacity: this.readNumber(data, ['capacity', 'Capacidad']),
          isActive: this.readBoolean(data, ['isActive', 'Activo']),
          routeId: data['routeId'] as string | undefined,
          driverId: data['driverId'] as string | undefined,
          year: data['year'] as number | undefined,
          createdAt: data['createdAt'] as string | null | undefined,
          updatedAt: data['updatedAt'] as string | null | undefined,
        };
      });

      this.buses.set(mappedBuses);
    }, (error) => {
      console.error('[GtuBusesService] Error al leer buses:', error);
    });
  }

  async createBus(formValues: Record<string, string>) {
    const bus = this.mapRecordFormToBus(formValues);
    const now = new Date().toISOString();

    try {
      await this.inFirebaseContext(() => addDoc(this.busesCollection, {
        plate: bus.plate,
        model: bus.model,
        capacity: bus.capacity,
        isActive: bus.isActive,
        routeId: '',
        driverId: '',
        year: new Date().getFullYear(),
        createdAt: now,
        updatedAt: now,
      }));
      console.info('[GtuBusesService] Bus creado exitosamente');
      this.notificationService.logChange('CREATE', `Se creó el bus "${bus.plate}"`);
    } catch (error) {
      console.error('[GtuBusesService] Error al crear bus:', error);
    }
  }

  async editBus(formValues: Record<string, string>) {
    const bus = this.mapRecordFormToBus(formValues);

    if (!bus.id) {
      return;
    }

    try {
      const busDocRef = doc(this.firestore, `Buses/${bus.id}`);
      await this.inFirebaseContext(() => updateDoc(busDocRef, {
        plate: bus.plate,
        model: bus.model,
        capacity: bus.capacity,
        isActive: bus.isActive,
        updatedAt: new Date().toISOString(),
      }));
      console.info('[GtuBusesService] Bus actualizado exitosamente');
      this.notificationService.logChange('EDIT', `Se actualizó el bus "${bus.plate}"`);
      this.busToEdit.set(null);
    } catch (error) {
      console.error('[GtuBusesService] Error al actualizar bus:', error);
    }
  }

  async deleteBus(id: string | number) {
    const busObj = this.buses().find((bus) => bus.id?.toString() === id.toString());
    const busName = busObj ? busObj.plate : `con ID ${id}`;

    try {
      const busDocRef = doc(this.firestore, `Buses/${id.toString()}`);
      await this.inFirebaseContext(() => deleteDoc(busDocRef));
      console.info('[GtuBusesService] Bus eliminado exitosamente');
      this.notificationService.logChange('DELETE', `Se eliminó el bus "${busName}"`);
    } catch (error) {
      console.error('[GtuBusesService] Error al eliminar bus:', error);
    }
  }

  busSelectedToEdit(bus: Bus) {
    this.busToEdit.set(bus);
  }

  selectBus(bus: Bus) {
    this.busSelected.set(bus);
  }

  clearBusSelected() {
    this.busSelected.set(null);
  }
}