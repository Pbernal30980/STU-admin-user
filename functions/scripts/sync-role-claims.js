#!/usr/bin/env node
/**
 * Asigna el custom claim `role` ("admin" | "conductor") a las cuentas existentes,
 * a partir del campo Usuarios.Rol ("ADMIN" | "DRIVER" | "CONDUCTOR").
 *
 * No requiere el plan Blaze: se ejecuta localmente con Admin SDK.
 *
 * Uso (desde la carpeta functions):
 *   1. Credenciales (una sola vez):  gcloud auth application-default login
 *   2. Simulación (no cambia nada): node scripts/sync-role-claims.js --project stu-calima
 *   3. Aplicar:                      node scripts/sync-role-claims.js --project stu-calima --apply
 *
 * Con los emuladores, definir FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST.
 *
 * Después de aplicarlo, cada usuario debe cerrar e iniciar sesión (o esperar hasta 1 h)
 * para que su token incluya el claim.
 */
const admin = require("firebase-admin");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const projectIndex = args.indexOf("--project");
const projectId = projectIndex >= 0 ? args[projectIndex + 1] : process.env.GCLOUD_PROJECT;

if (!projectId) {
  console.error("Falta --project <id>");
  process.exit(1);
}

function roleFromFirestoreRol(rol) {
  if (typeof rol !== "string") return null;
  const normalized = rol.trim().toUpperCase();
  if (normalized === "ADMIN") return "admin";
  if (normalized === "DRIVER" || normalized === "CONDUCTOR") return "conductor";
  return null;
}

(async () => {
  admin.initializeApp({projectId});
  const users = await admin.firestore().collection("Usuarios").get();
  const summary = {updated: 0, unchanged: 0, skipped: 0, missingAuth: 0};

  for (const doc of users.docs) {
    const role = roleFromFirestoreRol(doc.get("Rol"));
    const label = `${doc.id} (${doc.get("Correo") || "sin correo"}, Rol=${doc.get("Rol")})`;
    if (!role) {
      summary.skipped++;
      console.log(`OMITIDO     ${label}: rol no reconocido`);
      continue;
    }

    let authUser;
    try {
      authUser = await admin.auth().getUser(doc.id);
    } catch (error) {
      summary.missingAuth++;
      console.log(`SIN CUENTA  ${label}: no existe en Firebase Auth`);
      continue;
    }

    const current = (authUser.customClaims || {}).role;
    if (current === role) {
      summary.unchanged++;
      console.log(`SIN CAMBIO  ${label}: role=${role}`);
      continue;
    }

    console.log(`${apply ? "ASIGNADO   " : "ASIGNARÍA  "} ${label}: role ${current || "(ninguno)"} → ${role}`);
    if (apply) {
      await admin.auth().setCustomUserClaims(doc.id, {...(authUser.customClaims || {}), role});
    }
    summary.updated++;
  }

  console.log(`\n${apply ? "Aplicado" : "Simulación (use --apply para aplicar)"}:`, summary);
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
