import { Component, computed, inject, signal } from '@angular/core';
import { HeaderComponent } from "../../components/header/header.component";
import { ShowFormComponent } from "../../../shared/showForm/showForm.component";
import { GtuUsersService } from '../../services/gtu-users.service';
import { Form } from '../../interfaces/models.interface';

@Component({
  selector: 'app-users-page',
  imports: [HeaderComponent, ShowFormComponent],
  templateUrl: './users-page.component.html',
})
export default class UsersPageComponent {
  service = inject(GtuUsersService);

  // Señales para persistir los valores de cada campo en el formulario
  nameValue = signal('');
  lastnameValue = signal('');
  emailValue = signal('');
  passwordValue = signal('');
  roleValue = signal('DRIVER'); // Por defecto 'DRIVER'

  nameError = signal<string | null>(null);
  lastnameError = signal<string | null>(null);
  emailError = signal<string | null>(null);
  passwordError = signal<string | null>(null);
  roleError = signal<string | null>(null);

  usersForm = computed<Form[]>(() => {
    const currentRole = this.roleValue();

    const baseForm: Form[] = [
      {
        title: 'Nombre del usuario',
        type: 'text',
        id: 'name',
        value: this.nameValue,
        error: this.nameError,
        validation: (val: string) => {
          return val.trim() === '' ? 'El nombre del usuario es obligatorio' : null;
        }
      },
      {
        title: 'Apellido del usuario',
        type: 'text',
        id: 'lastname',
        value: this.lastnameValue,
        error: this.lastnameError,
        validation: (val: string) => {
          return val.trim() === '' ? 'El apellido del usuario es obligatorio' : null;
        }
      }
    ];

    if (currentRole === 'ADMIN') {
      return [
        ...baseForm,
        {
          title: 'Correo electrónico',
          type: 'email',
          id: 'email',
          value: this.emailValue,
          error: this.emailError,
          validation: (val: string) => {
            if (val.trim() === '') return 'El correo electrónico es obligatorio';
            if (!/^[\w-.]+@([\w-]+\.)+[\w-]{2,4}$/.test(val)) return 'Formato de correo inválido';
            return null;
          }
        },
        {
          title: 'Contraseña',
          type: 'password',
          id: 'password',
          value: this.passwordValue,
          error: this.passwordError,
          validation: (val: string) => {
            return val.trim() === '' ? 'La contraseña es obligatoria' : 
                   val.length < 6 ? 'La contraseña debe tener al menos 6 caracteres' : null;
          }
        },
        {
          title: 'Rol del usuario (DRIVER, ADMIN)',
          type: 'text',
          id: 'role',
          value: this.roleValue,
          error: this.roleError
        }
      ];
    }

    return [
      ...baseForm,
      {
        title: 'Contraseña',
        type: 'password',
        id: 'password',
        value: this.passwordValue,
        error: this.passwordError,
        validation: (val: string) => {
          return val.trim() === '' ? 'La contraseña es obligatoria' :
                 val.length < 6 ? 'La contraseña debe tener al menos 6 caracteres' : null;
        }
      },
      {
        title: 'Rol del usuario (DRIVER, ADMIN)',
        type: 'text',
        id: 'role',
        value: this.roleValue,
        error: this.roleError
      }
    ];
  });

  async createUser(formValues: Record<string, string>) {
    try {
      await this.service.createUser(formValues);
      this.resetForm();
    } catch (error: any) {
      console.error('[UsersPage] Error al crear usuario:', error.message || error);
    }
  }

  resetForm() {
    this.nameValue.set('');
    this.lastnameValue.set('');
    this.emailValue.set('');
    this.passwordValue.set('');
    this.roleValue.set('DRIVER');
    this.nameError.set(null);
    this.lastnameError.set(null);
    this.emailError.set(null);
    this.passwordError.set(null);
    this.roleError.set(null);
  }
}
