import { EnvironmentInjector, Injectable, inject, runInInjectionContext, signal } from '@angular/core';
import { Firestore, collection, onSnapshot } from '@angular/fire/firestore';
import { FleetLocation, toFleetLocation } from './fleet-status';

/**
 * RF-ADM-06: ubicación en tiempo real de toda la flota en operación.
 * Escucha la colección ubicaciones_activas (un documento por bus con recorrido iniciado).
 * La suscripción se abre al entrar a la página de flota y se cierra al salir.
 */
@Injectable({ providedIn: 'root' })
export class GtuFleetService {
  private readonly injector = inject(EnvironmentInjector);
  private readonly firestore = inject(Firestore);

  readonly locations = signal<FleetLocation[]>([]);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);

  private unsubscribe: (() => void) | null = null;

  start(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = runInInjectionContext(this.injector, () =>
      onSnapshot(
        collection(this.firestore, 'ubicaciones_activas'),
        (snapshot) => {
          const mapped = snapshot.docs
            .map((docSnap) => toFleetLocation(docSnap.id, docSnap.data()))
            .filter((location): location is FleetLocation => location !== null);
          this.locations.set(mapped);
          this.loaded.set(true);
          this.error.set(null);
        },
        (error) => {
          console.error('[GtuFleetService] Error al leer ubicaciones activas:', error);
          this.error.set('No fue posible leer la ubicación de la flota.');
          this.loaded.set(true);
        },
      ),
    );
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
