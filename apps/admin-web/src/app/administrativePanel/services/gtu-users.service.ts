import { Injectable, signal, inject } from '@angular/core';
import { User } from '../interfaces/models.interface';
import { GtuNotificationService } from './gtu-notification.service';
// Importamos onSnapshot en lugar de collectionData
import { Firestore, collection, deleteDoc, doc, getDoc, onSnapshot, setDoc, writeBatch } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser as deleteAuthUser, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class GtuUsersService {
  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private auth = inject(Auth);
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
          password: data['Contrasena'] || data['password'] || 'No disponible',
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

  private async hashPassword(password: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  private async signOutSecondaryAuthQuietly(): Promise<void> {
    try {
      await this.secondaryAuth.signOut();
    } catch {
      // No-op: evita bloquear el flujo por un fallo de cierre de sesión secundaria.
    }
  }

  private async deleteAuthAccountForUser(user: User): Promise<void> {
    const email = user.email?.trim();
    const password = user.password?.trim();

    if (!email || !password) {
      throw new Error('No se puede eliminar la cuenta de autenticación: faltan credenciales del usuario.');
    }

    try {
      const credential = await signInWithEmailAndPassword(this.secondaryAuth, email, password);
      await deleteAuthUser(credential.user);
    } finally {
      await this.signOutSecondaryAuthQuietly();
    }
  }

  async createUser(form: Record<string, string>) {
    const fullName = `${form['name']} ${form['lastname']}`;
    const role = form['role'].toUpperCase();
    const email = role === 'ADMIN' && form['email']
      ? form['email']
      : `${form['name'].toLowerCase()}.${form['lastname'].toLowerCase()}@gtu.com`;
    const password = form['password'];

    if (!password || password.trim().length < 6) {
      throw new Error('La contraseña es obligatoria y debe tener al menos 6 caracteres');
    }

    const newUser: any = {
      Nombre: fullName,
      Correo: email,
      Rol: role
    };

    try {
      if (!this.auth.currentUser) {
        throw new Error('No hay una sesión de administrador activa');
      }

      const userCredential = await createUserWithEmailAndPassword(this.secondaryAuth, email, password);
      const uid = userCredential.user.uid;

      try {
        await setDoc(doc(this.firestore, 'Usuarios', uid), {
          ...newUser,
          Contrasena: password,
        });
      } catch (persistError) {
        await userCredential.user.delete();
        throw persistError;
      }

      await this.signOutSecondaryAuthQuietly();

      console.info('[GtuUsersService] Usuario creado exitosamente en Firebase');
      const roleText = role === 'ADMIN' ? 'Administrador' : 'Conductor';
      this.notificationService.logChange('CREATE', `Se creó el usuario "${fullName}" como ${roleText}`);
    } catch (error: any) {
      // Si la cuenta Auth ya existe pero no está en Firestore, la recuperamos con la contraseña ingresada.
      if (error?.code === 'auth/email-already-in-use') {
        const existingFirestoreUser = this.users().find(
          u => (u.email || '').toLowerCase() === email.toLowerCase()
        );

        if (existingFirestoreUser) {
          throw new Error('Ya existe un usuario en el panel con ese correo.');
        }

        try {
          const existingCredential = await signInWithEmailAndPassword(this.secondaryAuth, email, password);
          await setDoc(doc(this.firestore, 'Usuarios', existingCredential.user.uid), {
            ...newUser,
            Contrasena: password,
          });
          await this.signOutSecondaryAuthQuietly();
          this.notificationService.logChange('CREATE', `Se restauró el usuario "${fullName}" desde una cuenta existente`);
          return;
        } catch {
          await this.signOutSecondaryAuthQuietly();
          throw new Error('El correo ya existe en autenticación. Use la misma contraseña anterior o cambie el correo.');
        }
      }

      console.error('[GtuUsersService] Error al crear usuario:', error);
      // Si el error es de Firebase Auth (email ya registrado, etc.)
      if (error.code === 'auth/email-already-in-use') {
        console.error('[GtuUsersService] El correo ya está registrado en Firebase Auth.');
      }
      throw error;
    }
  }


  async deleteUser(id: string | number) {
    const userObj = this.users().find(u => u.id?.toString() === id.toString());
    const userName = userObj ? userObj.name : `con ID ${id}`;

    if (userObj && userObj.email === 'pedro.bernal@correounivalle.edu.co') {
      console.warn('[GtuUsersService] Intento bloqueado: no se puede eliminar al superusuario supremo.');
      return;
    }

    try {
      if (!userObj) {
        throw new Error('No se encontró el usuario a eliminar en memoria.');
      }

      await this.deleteAuthAccountForUser(userObj);

      const assignmentRef = doc(this.firestore, `Asignaciones/${id.toString()}`);
      const assignmentSnap = await getDoc(assignmentRef);
      const batch = writeBatch(this.firestore);

      if (assignmentSnap.exists()) {
        const assignmentData = assignmentSnap.data() as Record<string, unknown>;
        const busId = typeof assignmentData['idBus'] === 'string' ? assignmentData['idBus'] : '';

        batch.delete(assignmentRef);

        if (busId) {
          const busRef = doc(this.firestore, `Buses/${busId}`);
          batch.update(busRef, {
            routeId: '',
            driverId: '',
            updatedAt: new Date().toISOString(),
          });
        }
      }

      const userDocRef = doc(this.firestore, `Usuarios/${id.toString()}`);
      batch.delete(userDocRef);
      await batch.commit();

      console.info('[GtuUsersService] Usuario eliminado de Firebase');
      await this.notificationService.logChange('DELETE', `Se eliminó el usuario "${userName}"`);
    } catch (error: any) {
      console.error('[GtuUsersService] Error al eliminar usuario:', error);
      throw error;
    }
  }

  addUser(user: User) {
    this.userSelected.set(user);
  }

  clearUserSelected() {
    this.userSelected.set(null);
  }
}
