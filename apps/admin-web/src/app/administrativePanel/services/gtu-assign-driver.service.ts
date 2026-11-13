import { Injectable, signal, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { AssignDriver } from '../interfaces/models.interface';
import { GtuNotificationService } from './gtu-notification.service';
import { GtuRoutesService } from './gtu-routes.service';
import { GtuUsersService } from './gtu-users.service';
import { Firestore, collection, doc, onSnapshot, writeBatch } from '@angular/fire/firestore';

@Injectable({ providedIn: 'root' })
export class GtuAssignDriverService {
  private readonly injector = inject(EnvironmentInjector);

  /** Ejecuta una llamada de AngularFire dentro del contexto de inyección (evita advertencias de zona). */
  private inFirebaseContext<T>(call: () => T): T {
    return runInInjectionContext(this.injector, call);
  }

  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private routesService = inject(GtuRoutesService);
  private usersService = inject(GtuUsersService);
  private assignmentsCollection = collection(this.firestore, 'Asignaciones');

  assignDrivers = signal<AssignDriver[]>([]);

  constructor() {
    this.loadData();
  }

  loadData() {
    onSnapshot(this.assignmentsCollection, (snapshot) => {
      const mapped: AssignDriver[] = snapshot.docs.map(docSnap => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          driverId: data['idConductor'] || '',
          routeId: data['idRuta'] || '',
          busId: data['idBus'] || '',
          isActive: data['isActive'] ?? false,
          assignedAt: data['assignedAt'] ?? null
        };
      });
      this.assignDrivers.set(mapped);
    }, (error) => {
      console.error('[GtuAssignDriverService] Error al leer asignaciones de Firestore:', error);
    });
  }

  async createDriverAssignment(routeId: string, driverId: string, busId: string): Promise<boolean> {
    if (!routeId || !driverId || !busId) {
      console.warn('[GtuAssignDriverService] Faltan datos para crear asignación:', { routeId, driverId, busId });
      return false;
    }

    const existingAssignment = this.assignDrivers().find(a => a.driverId === driverId);
    const busInUse = this.assignDrivers().find(a => a.busId === busId && a.driverId !== driverId);
    if (busInUse) {
      console.warn('[GtuAssignDriverService] El bus ya está asignado a otro conductor:', busInUse);
      return false;
    }

    try {
      const now = new Date().toISOString();

      const assignmentDocRef = doc(this.firestore, `Asignaciones/${driverId}`);
      const busDocRef = doc(this.firestore, `Buses/${busId}`);
      const batch = this.inFirebaseContext(() => writeBatch(this.firestore));

      batch.set(assignmentDocRef, {
        idConductor: driverId,
        idRuta: routeId,
        idBus: busId,
        isActive: true,
        assignedAt: existingAssignment?.assignedAt || now,
        updatedAt: now
      });

      batch.update(busDocRef, {
        routeId,
        driverId,
        updatedAt: now
      });

      if (existingAssignment && existingAssignment.busId && existingAssignment.busId !== busId) {
        const previousBusRef = doc(this.firestore, `Buses/${existingAssignment.busId}`);
        batch.update(previousBusRef, {
          routeId: '',
          driverId: '',
          updatedAt: now
        });
      }

      await batch.commit();
      console.info('[GtuAssignDriverService] Asignación creada exitosamente en Firebase');
      
      const route = this.routesService.routes().find(r => r.id === routeId);
      const driver = this.usersService.users().find(u => u.id === driverId);
      const routeName = route ? route.name : `Ruta ${routeId}`;
      const driverName = driver ? driver.name : `Conductor ${driverId}`;
      await this.notificationService.logChange('ASSIGN', `Se asignó el bus "${busId}" con el conductor "${driverName}" a la ruta "${routeName}"`);
      return true;
    } catch (error) {
      console.error('[GtuAssignDriverService] Error al crear asignación:', error);
      return false;
    }
  }

  async deleteDriverAssignment(id: string): Promise<boolean> {
    const assignmentObj = this.assignDrivers().find(a => a.id === id);
    let logMessage = 'Se eliminó una asignación de conductor';
    if (assignmentObj) {
      const route = this.routesService.routes().find(r => r.id === assignmentObj.routeId);
      const driver = this.usersService.users().find(u => u.id === assignmentObj.driverId);
      const routeName = route ? route.name : `Ruta ${assignmentObj.routeId}`;
      const driverName = driver ? driver.name : `Conductor ${assignmentObj.driverId}`;
      logMessage = `Se desasignó el bus "${assignmentObj.busId}" con el conductor "${driverName}" de la ruta "${routeName}"`;
    }

    try {
      const batch = this.inFirebaseContext(() => writeBatch(this.firestore));
      const docRef = doc(this.firestore, `Asignaciones/${id}`);
      batch.delete(docRef);

      if (assignmentObj?.busId) {
        const busDocRef = doc(this.firestore, `Buses/${assignmentObj.busId}`);
        batch.update(busDocRef, {
          routeId: '',
          driverId: '',
          updatedAt: new Date().toISOString()
        });
      }

      await batch.commit();
      console.info('[GtuAssignDriverService] Asignación eliminada exitosamente de Firebase');
      await this.notificationService.logChange('DELETE', logMessage);
      return true;
    } catch (error) {
      console.error('[GtuAssignDriverService] Error al eliminar asignación:', error);
      return false;
    }
  }
}
