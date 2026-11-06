import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth, authState } from '@angular/fire/auth';
import { firstValueFrom } from 'rxjs';
import { environment } from '../environments/environment';
import { GtuAuthService } from '../app/administrativePanel/services/gtu-auth.service';

/**
 * Protege el panel: exige una sesión de Firebase Auth Y el rol de administrador
 * (custom claim `role == "admin"`, o Usuarios.Rol durante la transición).
 * Un conductor autenticado no puede entrar al panel.
 */
export const adminGuard: CanActivateFn = async () => {
  if (environment.authBypass) {
    return true;
  }

  const router = inject(Router);
  const auth = inject(Auth);
  const authService = inject(GtuAuthService);

  const user = await firstValueFrom(authState(auth));
  if (user && (await authService.isAdmin(user))) {
    return true;
  }

  return router.createUrlTree(['/login']);
};
