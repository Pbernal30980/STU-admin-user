import { Injectable, signal, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Firestore, collection, addDoc, query, orderBy, limit, onSnapshot, doc, deleteDoc } from '@angular/fire/firestore';

export interface GtuNotification {
  id?: string;
  type: 'CREATE' | 'EDIT' | 'DELETE' | 'ASSIGN';
  message: string;
  timestamp: any;
  user: string;
}

@Injectable({ providedIn: 'root' })
export class GtuNotificationService {
  private readonly injector = inject(EnvironmentInjector);

  /** Ejecuta una llamada de AngularFire dentro del contexto de inyección (evita advertencias de zona). */
  private inFirebaseContext<T>(call: () => T): T {
    return runInInjectionContext(this.injector, call);
  }

  private firestore = inject(Firestore);
  private notificationsCollection = collection(this.firestore, 'Notificaciones');

  notifications = signal<GtuNotification[]>([]);

  constructor() {
    this.loadNotifications();
  }

  loadNotifications() {
    const q = query(this.notificationsCollection, orderBy('timestamp', 'desc'), limit(15));
    onSnapshot(q, (snapshot) => {
      const mapped = snapshot.docs.map(docSnap => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          type: data['type'] || 'CREATE',
          message: data['message'] || '',
          timestamp: data['timestamp']?.toDate() || new Date(),
          user: data['user'] || 'Sistema'
        } as GtuNotification;
      });
      this.notifications.set(mapped);
    }, (error) => {
      console.error('[GtuNotificationService] Error al leer notificaciones de Firestore:', error);
    });
  }

  async logChange(type: 'CREATE' | 'EDIT' | 'DELETE' | 'ASSIGN', message: string) {
    const userName = localStorage.getItem('userName') || 'Admin';
    try {
      await this.inFirebaseContext(() => addDoc(this.notificationsCollection, {
        type,
        message,
        timestamp: new Date(),
        user: userName
      }));
      console.info(`[GtuNotificationService] Cambió registrado: [${type}] ${message}`);
    } catch (error) {
      console.error('[GtuNotificationService] Error al guardar notificación en Firestore:', error);
    }
  }

  async deleteNotification(id: string) {
    try {
      const docRef = doc(this.firestore, `Notificaciones/${id}`);
      await this.inFirebaseContext(() => deleteDoc(docRef));
      console.info(`[GtuNotificationService] Notificación eliminada: ${id}`);
    } catch (error) {
      console.error('[GtuNotificationService] Error al eliminar notificación:', error);
    }
  }

  async deleteAllNotifications() {
    try {
      const currentNotifications = this.notifications();
      const promises = currentNotifications.map(n => {
        if (n.id) {
          const docRef = doc(this.firestore, `Notificaciones/${n.id}`);
          return this.inFirebaseContext(() => deleteDoc(docRef));
        }
        return Promise.resolve();
      });
      await Promise.all(promises);
      console.info('[GtuNotificationService] Todas las notificaciones fueron eliminadas');
    } catch (error) {
      console.error('[GtuNotificationService] Error al eliminar todas las notificaciones:', error);
    }
  }
}
