/**
 * Roles del sistema (decisión 8): se guardan como custom claim `role` en Firebase Auth.
 * El campo `Usuarios.Rol` ("ADMIN" / "DRIVER") se conserva para la interfaz y como
 * alternativa durante la transición, mientras haya cuentas sin claim.
 */
export type AppRole = "admin" | "conductor";

/** Convierte el valor de `Usuarios.Rol` al rol del claim. */
export function roleFromFirestoreRol(rol: unknown): AppRole | null {
  if (typeof rol !== "string") return null;
  const normalized = rol.trim().toUpperCase();
  if (normalized === "ADMIN") return "admin";
  if (normalized === "DRIVER" || normalized === "CONDUCTOR") return "conductor";
  return null;
}

/** Convierte el rol del claim al valor que muestra el panel en `Usuarios.Rol`. */
export function firestoreRolFromRole(role: AppRole): "ADMIN" | "DRIVER" {
  return role === "admin" ? "ADMIN" : "DRIVER";
}

export function isAppRole(value: unknown): value is AppRole {
  return value === "admin" || value === "conductor";
}

/**
 * Rol efectivo: primero el claim del token; si no existe, el campo `Usuarios.Rol`.
 */
export function resolveRole(tokenRole: unknown, firestoreRol: unknown): AppRole | null {
  return isAppRole(tokenRole) ? tokenRole : roleFromFirestoreRol(firestoreRol);
}

export interface CreateAccountInput {
  fullName: string;
  email: string;
  password: string;
  role: AppRole;
}

/** Valida los datos de creación de cuenta; devuelve un mensaje de error o los datos limpios. */
export function validateCreateAccount(data: unknown): {error: string} | {value: CreateAccountInput} {
  const raw = (data ?? {}) as Record<string, unknown>;
  const fullName = typeof raw["fullName"] === "string" ? raw["fullName"].trim() : "";
  const email = typeof raw["email"] === "string" ? raw["email"].trim().toLowerCase() : "";
  const password = typeof raw["password"] === "string" ? raw["password"] : "";
  const role = raw["role"];

  if (!fullName || fullName.length > 120) return {error: "El nombre es obligatorio (máximo 120 caracteres)."};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return {error: "El correo no es válido."};
  if (password.length < 6) return {error: "La contraseña debe tener al menos 6 caracteres."};
  if (!isAppRole(role)) return {error: "El rol debe ser \"admin\" o \"conductor\"."};
  return {value: {fullName, email, password, role}};
}
