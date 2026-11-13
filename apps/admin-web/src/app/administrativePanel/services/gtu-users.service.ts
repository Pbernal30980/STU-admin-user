import { Injectable, signal, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { User } from '../interfaces/models.interface';
import { GtuNotificationService } from './gtu-notification.service';
// Importamos onSnapshot en lugar de collectionData
import { Firestore, collection, doc, onSnapshot, setDoc } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class GtuUsersService {
  private readonly injector = inject(EnvironmentInjector);

  /** Ejecuta una llamada de AngularFire dentro del contexto de inyección (evita advertencias de zona). */
  private inFirebaseContext<T>(call: () => T): T {
    return runInInjectionContext(this.injector, call);
  }

  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private auth = inject(Auth);
  private functions = inject(Functions);
  private secondaryFirebaseApp = initializeApp(environment.firebase, 'admin-user-creation');
  private secondaryAuth = getAuth(this.secondaryFirebaseApp);
  
  // Referencia directa a tu colección en la base de datos
  private usersCollection = collection(this.firestore, 'Usuarios');

  users = signal<User[]>([]);
  userSelected = signal<User | null>(null);
  userDriver = signal<User[]>([]);

  constructor() {
    // Iniciamos la escucha en tiempo real apenas arranca el servicio
    this.loadUsers();
  }

  loadUsers() {
    // onSnapshot es la función nativa de Firebase. Lee y reacciona a cambios en tiempo real
    // sin sufrir los bugs de tipado de las librerías intermedias de Angular.
    onSnapshot(this.usersCollection, (snapshot) => {
      
      const mappedUsers: User[] = snapshot.docs.map(docSnap => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          // Añadimos un fallback (||) por si algún campo llega vacío y no rompa la vista
          name: data['Nombre'] || 'Sin nombre',
          email: data['Correo'] || 'Sin correo',
          // Estandarizamos el rol a mayúsculas y manejamos variaciones comunes
          role: (data['Rol'] || 'DRIVER').toString().toUpperCase().includes('ADMIN') ? 'ADMIN' : 
                (data['Rol'] || 'DRIVER').toString().toUpperCase().includes('CONDUCTOR') ? 'DRIVER' :
                (data['Rol'] || 'DRIVER').toString().toUpperCase(),
          status: 'ACTIVE'
        };
      });

      // Actualizamos las señales. ¡La tabla en el HTML reaccionará sola!
      this.users.set(mappedUsers);
      
      // Estandarizamos a mayúsculas para evitar problemas de case sensitivity. Solo conductores (DRIVER).
      this.userDriver.set(mappedUsers.filter(u => 
        u.role.toUpperCase() === 'DRIVER'
      ));
      
    }, (error) => {
      console.error('[GtuUsersService] Error al leer usuarios en tiempo real:', error);
    });
  }

  private async signOutSecondaryAuthQuietly(): Promise<void> {
    try {
      await this.secondaryAuth.signOut();
    } catch {
      // No-op: evita bloquear el flujo por un fallo de cierre de sesión secundaria.
    }
  }

  async createUser(form: Record<string, string>) {
    const fullName = `${form['name']} ${form['lastname']}`;
    const role = form['role'].toUpperCase();
    const email = role === 'ADMIN' && form['email']
      ? form['email']
      : `${form['name'].toLowerCase()}.${form['lastname'].toLowerCase()}@stu.com`;
    const password = form['password'];

    if (!password || password.trim().length < 6) {
      throw new Error('La contraseña es obligatoria y debe tener al menos 6 caracteres');
    }

    if (!this.auth.currentUser) {
      throw new Error('No hay una sesión de administrador activa');
    }

    const roleText = role === 'ADMIN' ? 'Administrador' : 'Conductor';

    if (environment.serverAccountManagement) {
      // RF-ADM-04: la cuenta se crea en el servidor con Admin SDK y recibe el custom claim de rol.
      const createUserAccount = this.inFirebaseContext(() => httpsCallable<
        { fullName: string; email: string; password: string; role: 'admin' | 'conductor' },
        { success: boolean; uid: string }
      >(this.functions, 'createUserAccount'));

      try {
        await createUserAccount({
          fullName,
          email,
          password,
          role: role === 'ADMIN' ? 'admin' : 'conductor',
        });
      } catch (error: any) {
        if (error?.code === 'functions/already-exists') {
          throw new Error('Ya existe una cuenta con ese correo.');
        }
        console.error('[GtuUsersService] Error al crear usuario en el servidor:', error);
        throw error;
      }

      this.notificationService.logChange('CREATE', `Se creó el usuario "${fullName}" como ${roleText}`);
      return;
    }

    // TRANSICIÓN (sin plan Blaze): creación desde el cliente con una instancia secundaria
    // de Auth. La cuenta queda sin custom claim; las reglas usan Usuarios.Rol mientras tanto.
    const newUser = {
      Nombre: fullName,
      Correo: email,
      Rol: role
    };

    try {
      const userCredential = await createUserWithEmailAndPassword(this.secondaryAuth, email, password);
      const uid = userCredential.user.uid;

      try {
        await this.inFirebaseContext(() => setDoc(doc(this.firestore, 'Usuarios', uid), newUser));
      } catch (persistError) {
        await userCredential.user.delete();
        throw persistError;
      }

      console.info('[GtuUsersService] Usuario creado exitosamente en Firebase');
      this.notificationService.logChange('CREATE', `Se creó el usuario "${fullName}" como ${roleText}`);
    } catch (error: any) {
      if (error?.code === 'auth/email-already-in-use') {
        throw new Error('Ya existe una cuenta con ese correo.');
      }
      console.error('[GtuUsersService] Error al crear usuario:', error);
      throw error;
    } finally {
      await this.signOutSecondaryAuthQuietly();
    }
  }


  async deleteUser(id: string | number) {
    const userObj = this.users().find(u => u.id?.toString() === id.toString());
    const userName = userObj ? userObj.name : `con ID ${id}`;

    try {
      if (!userObj) {
        throw new Error('No se encontró el usuario a eliminar en memoria.');
      }

      const manageUserAccount = this.inFirebaseContext(() => httpsCallable<
        { action: 'deleteUser'; userId: string },
        { success: boolean }
      >(this.functions, 'manageUserAccount'));
      await manageUserAccount({ action: 'deleteUser', userId: id.toString() });

      console.info('[GtuUsersService] Usuario eliminado de Firebase');
      await this.notificationService.logChange('DELETE', `Se eliminó el usuario "${userName}"`);
    } catch (error: any) {
      console.error('[GtuUsersService] Error al eliminar usuario:', error);
      throw error;
    }
  }

  async changeDriverPassword(userId: string, newPassword: string): Promise<void> {
    if (!newPassword || newPassword.length < 6) {
      throw new Error('La contraseña debe tener al menos 6 caracteres.');
    }

    const changePassword = this.inFirebaseContext(() => httpsCallable<
      { action: 'changeDriverPassword'; userId: string; newPassword: string },
      { success: boolean }
    >(this.functions, 'manageUserAccount'));

    await changePassword({ action: 'changeDriverPassword', userId, newPassword });
    await this.notificationService.logChange('EDIT', 'Se actualizó la contraseña de un conductor');
  }

  addUser(user: User) {
    this.userSelected.set(user);
  }

  clearUserSelected() {
    this.userSelected.set(null);
  }
}
