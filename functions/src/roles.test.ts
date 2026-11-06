import {test} from "node:test";
import assert from "node:assert/strict";
import {firestoreRolFromRole, resolveRole, roleFromFirestoreRol, validateCreateAccount} from "./roles";

test("Usuarios.Rol se traduce al claim", () => {
  assert.equal(roleFromFirestoreRol("ADMIN"), "admin");
  assert.equal(roleFromFirestoreRol("driver"), "conductor");
  assert.equal(roleFromFirestoreRol("CONDUCTOR"), "conductor");
  assert.equal(roleFromFirestoreRol("USER_DELETE_PENDING"), null);
  assert.equal(roleFromFirestoreRol(undefined), null);
  assert.equal(firestoreRolFromRole("admin"), "ADMIN");
  assert.equal(firestoreRolFromRole("conductor"), "DRIVER");
});

test("el claim tiene prioridad sobre Usuarios.Rol", () => {
  assert.equal(resolveRole("conductor", "ADMIN"), "conductor");
  assert.equal(resolveRole(undefined, "ADMIN"), "admin");
  assert.equal(resolveRole("superuser", "DRIVER"), "conductor");
  assert.equal(resolveRole(undefined, undefined), null);
});

test("validación de creación de cuenta", () => {
  const ok = validateCreateAccount({fullName: " Juan Pérez ", email: "Juan.Perez@stu.com", password: "123456", role: "conductor"});
  assert.ok("value" in ok);
  assert.equal(ok.value.email, "juan.perez@stu.com");
  assert.equal(ok.value.fullName, "Juan Pérez");

  assert.ok("error" in validateCreateAccount({fullName: "", email: "a@b.co", password: "123456", role: "admin"}));
  assert.ok("error" in validateCreateAccount({fullName: "A", email: "no-es-correo", password: "123456", role: "admin"}));
  assert.ok("error" in validateCreateAccount({fullName: "A", email: "a@b.co", password: "123", role: "admin"}));
  assert.ok("error" in validateCreateAccount({fullName: "A", email: "a@b.co", password: "123456", role: "ADMIN"}));
  assert.ok("error" in validateCreateAccount(null));
});
