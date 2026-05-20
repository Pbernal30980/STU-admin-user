import { Injectable, signal, inject } from '@angular/core';
import { User } from '../interfaces/models.interface';
import { GtuNotificationService } from './gtu-notification.service';
// Importamos onSnapshot en lugar de collectionData
import { Firestore, collection, addDoc, deleteDoc, doc, onSnapshot } from '@angular/fire/firestore';
import { Auth, createUserWithEmailAndPassword } from '@angular/fire/auth';

@Injectable({ providedIn: 'root' })
export class GtuUsersService {
  private firestore = inject(Firestore);
  private notificationService = inject(GtuNotificationService);
  private auth = inject(Auth);
  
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
          password: 'Passw0rd',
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

  async createUser(form: Record<string, string>) {
    const fullName = `${form['name']} ${form['lastname']}`;
    const isAdmin = form['role'].toUpperCase() === 'ADMIN';
    const email = isAdmin ? form['email'] : `${form['name'].toLowerCase()}.${form['lastname'].toLowerCase()}@gtu.com`;

    const newUser: any = {
      Nombre: fullName,
      Correo: email,
      Rol: form['role'].toUpperCase()
    };

    try {
      // Si es administrador, registrar en Firebase Auth para que pueda iniciar sesión
      if (isAdmin && form['password']) {
        // Guardamos la referencia del usuario actual antes de crear el nuevo
        const currentUser = this.auth.currentUser;

        // Registrar en Firebase Authentication (esto es lo que permite el login)
        await createUserWithEmailAndPassword(this.auth, email, form['password']);

        // Guardar hash en Firestore solo como referencia (no se usa para autenticar)
        const hashedPassword = await this.hashPassword(form['password']);
        newUser.Contrasena = hashedPassword;

        // IMPORTANTE: createUserWithEmailAndPassword cambia la sesión activa al nuevo usuario.
        // Re-autenticamos al superadmin/admin que estaba logueado.
        if (currentUser) {
          // Forzamos la recarga del token del usuario original
          await this.auth.updateCurrentUser(currentUser);
        }
      }

      await addDoc(this.usersCollection, newUser);
      console.info('[GtuUsersService] Usuario creado exitosamente en Firebase');
      const roleText = form['role'].toUpperCase() === 'ADMIN' ? 'Administrador' : 'Conductor';
      this.notificationService.logChange('CREATE', `Se creó el usuario "${fullName}" como ${roleText}`);
    } catch (error: any) {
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
      const userDocRef = doc(this.firestore, `Usuarios/${id.toString()}`);
      await deleteDoc(userDocRef);
      console.info('[GtuUsersService] Usuario eliminado de Firebase');
      this.notificationService.logChange('DELETE', `Se eliminó el usuario "${userName}"`);
    } catch (error) {
      console.error('[GtuUsersService] Error al eliminar usuario:', error);
    }
  }

  addUser(user: User) {
    this.userSelected.set(user);
  }

  clearUserSelected() {
    this.userSelected.set(null);
  }
}
