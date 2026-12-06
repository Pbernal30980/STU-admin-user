/**
 * Pruebas de integración de las Cloud Functions contra los emuladores de Firestore y Auth.
 *
 * Se ejecutan con `npm run test:functions:emulator` desde la raíz del repositorio
 * (levanta los emuladores y los apaga al terminar). Cada prueba parte de emuladores vacíos.
 */
import {after, afterEach, before, beforeEach, describe, mock, test} from "node:test";
import assert from "node:assert/strict";
import * as admin from "firebase-admin";
import {HttpsError} from "firebase-functions/v2/https";
import {calcularETA, createUserAccount, generateRoutePath, manageUserAccount} from "./index";

const PROTECTED_ADMIN_EMAIL = "pedro.bernal@correounivalle.edu.co";

interface TestAuth {
  uid: string;
  token?: Record<string, unknown>;
}

const ADMIN: TestAuth = {uid: "admin-1", token: {role: "admin"}};
const DRIVER: TestAuth = {uid: "driver-1", token: {role: "conductor"}};

const db = () => admin.firestore();

function projectId(): string {
  return process.env.GCLOUD_PROJECT ?? "demo-stu";
}

/** Invoca un callable v2 con la forma de petición que recibe en producción. */
async function call<T = unknown>(
  fn: {run: (request: never) => unknown},
  data: unknown,
  auth?: TestAuth
): Promise<T> {
  const request = {
    data,
    auth: auth ? {uid: auth.uid, token: auth.token ?? {}} : undefined,
    rawRequest: {},
    acceptsStreaming: false,
  };
  return await fn.run(request as never) as T;
}

async function assertHttpsError(promise: Promise<unknown>, code: string, messagePart?: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof HttpsError, `se esperaba HttpsError y llegó: ${String(error)}`);
    assert.equal(error.code, code);
    if (messagePart) assert.match(error.message, new RegExp(messagePart));
    return true;
  });
}

async function clearEmulators(): Promise<void> {
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const responses = await Promise.all([
    fetch(`http://${firestoreHost}/emulator/v1/projects/${projectId()}/databases/(default)/documents`, {method: "DELETE"}),
    fetch(`http://${authHost}/emulator/v1/projects/${projectId()}/accounts`, {method: "DELETE"}),
  ]);
  responses.forEach((response) => assert.ok(response.ok, `no se pudo limpiar el emulador: ${response.status}`));
}

async function authUserExists(uid: string): Promise<boolean> {
  try {
    await admin.auth().getUser(uid);
    return true;
  } catch (error) {
    if ((error as {code?: string}).code === "auth/user-not-found") return false;
    throw error;
  }
}

/** Intenta iniciar sesión en el emulador de Auth con correo y contraseña. */
async function canSignIn(email: string, password: string): Promise<boolean> {
  const response = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({email, password, returnSecureToken: true}),
    }
  );
  return response.ok;
}

/** Crea una cuenta en Auth y su perfil en Usuarios, como quedaría tras createUserAccount. */
async function seedAccount(uid: string, email: string, rol: string, extra: Record<string, unknown> = {}): Promise<void> {
  await admin.auth().createUser({uid, email, password: "inicial123"});
  await db().collection("Usuarios").doc(uid).set({Nombre: uid, Correo: email, Rol: rol, ...extra});
}

before(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error(
      "Faltan los emuladores de Firestore y Auth: ejecuta estas pruebas con `npm run test:functions:emulator`."
    );
  }
});

beforeEach(async () => {
  await clearEmulators();
});

afterEach(() => {
  mock.restoreAll();
});

after(async () => {
  await admin.app().delete();
});

describe("createUserAccount (RF-ADM-04)", () => {
  const newDriver = {fullName: "  Ana López ", email: " Ana@STU.test ", password: "secreta1", role: "conductor"};

  test("rechaza a quien no ha iniciado sesión", async () => {
    await assertHttpsError(call(createUserAccount, newDriver), "unauthenticated");
  });

  test("rechaza a un conductor", async () => {
    await assertHttpsError(call(createUserAccount, newDriver, DRIVER), "permission-denied");
  });

  test("rechaza a una cuenta sin claim ni perfil en Usuarios", async () => {
    await assertHttpsError(call(createUserAccount, newDriver, {uid: "desconocido"}), "permission-denied");
  });

  test("el administrador crea un conductor con cuenta, claim y perfil", async () => {
    const result = await call<{success: boolean; uid: string; email: string}>(createUserAccount, newDriver, ADMIN);

    assert.equal(result.success, true);
    assert.equal(result.email, "ana@stu.test");

    const authUser = await admin.auth().getUser(result.uid);
    assert.equal(authUser.email, "ana@stu.test");
    assert.equal(authUser.displayName, "Ana López");
    assert.deepEqual(authUser.customClaims, {role: "conductor"});
    assert.equal(await canSignIn("ana@stu.test", "secreta1"), true);

    const profile = await db().collection("Usuarios").doc(result.uid).get();
    // El perfil no debe contener la contraseña ni ningún otro campo.
    assert.deepEqual(profile.data(), {Nombre: "Ana López", Correo: "ana@stu.test", Rol: "DRIVER"});
  });

  test("el administrador crea otro administrador", async () => {
    const result = await call<{uid: string}>(
      createUserAccount,
      {fullName: "Luis", email: "luis@stu.test", password: "secreta1", role: "admin"},
      ADMIN
    );

    assert.deepEqual((await admin.auth().getUser(result.uid)).customClaims, {role: "admin"});
    assert.equal((await db().collection("Usuarios").doc(result.uid).get()).data()?.["Rol"], "ADMIN");
  });

  test("un administrador en transición (sin claim, Usuarios.Rol) también puede crear cuentas", async () => {
    await db().collection("Usuarios").doc("admin-antiguo").set({Rol: "ADMIN"});

    const result = await call<{success: boolean}>(createUserAccount, newDriver, {uid: "admin-antiguo"});

    assert.equal(result.success, true);
  });

  test("el claim tiene prioridad: un claim de conductor no administra aunque Usuarios diga ADMIN", async () => {
    await db().collection("Usuarios").doc(DRIVER.uid).set({Rol: "ADMIN"});

    await assertHttpsError(call(createUserAccount, newDriver, DRIVER), "permission-denied");
  });

  test("con datos inválidos no crea ninguna cuenta", async () => {
    await assertHttpsError(call(createUserAccount, {...newDriver, password: "123"}, ADMIN), "invalid-argument");
    await assertHttpsError(call(createUserAccount, {...newDriver, email: "sin-arroba"}, ADMIN), "invalid-argument");
    await assertHttpsError(call(createUserAccount, {...newDriver, role: "superadmin"}, ADMIN), "invalid-argument");
    await assertHttpsError(call(createUserAccount, null, ADMIN), "invalid-argument");

    assert.equal((await admin.auth().listUsers()).users.length, 0);
    assert.equal((await db().collection("Usuarios").get()).size, 0);
  });

  test("informa cuando el correo ya está registrado", async () => {
    await admin.auth().createUser({email: "ana@stu.test", password: "otra1234"});

    await assertHttpsError(call(createUserAccount, newDriver, ADMIN), "already-exists");
    assert.equal((await db().collection("Usuarios").get()).size, 0);
  });

  test("si falla la asignación del rol, deshace la cuenta de Auth", async () => {
    mock.method(admin.auth(), "setCustomUserClaims", async () => {
      throw new Error("fallo simulado");
    });

    await assertHttpsError(call(createUserAccount, newDriver, ADMIN), "internal");

    assert.equal((await admin.auth().listUsers()).users.length, 0);
    assert.equal((await db().collection("Usuarios").get()).size, 0);
  });
});

describe("manageUserAccount", () => {
  describe("validaciones comunes", () => {
    test("rechaza a quien no ha iniciado sesión", async () => {
      await assertHttpsError(call(manageUserAccount, {action: "deleteUser", userId: "x"}), "unauthenticated");
    });

    test("rechaza a un conductor", async () => {
      await assertHttpsError(
        call(manageUserAccount, {action: "deleteUser", userId: "x"}, DRIVER),
        "permission-denied"
      );
    });

    test("exige un identificador de usuario válido", async () => {
      for (const userId of [undefined, "", "   ", "a/b", "x".repeat(129), 42]) {
        await assertHttpsError(call(manageUserAccount, {action: "deleteUser", userId}, ADMIN), "invalid-argument");
      }
    });

    test("rechaza acciones desconocidas", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");

      await assertHttpsError(call(manageUserAccount, {action: "promote", userId: "driver-2"}, ADMIN), "invalid-argument");
      await assertHttpsError(call(manageUserAccount, {userId: "driver-2"}, ADMIN), "invalid-argument");
    });

    test("informa cuando el usuario no existe", async () => {
      await assertHttpsError(call(manageUserAccount, {action: "deleteUser", userId: "fantasma"}, ADMIN), "not-found");
    });

    test("retira las contraseñas heredadas de Firestore una sola vez", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER", {Contrasena: "vieja"});
      await db().collection("Usuarios").doc("otro").set({Rol: "DRIVER", password: "vieja"});
      await db().collection("Usuarios").doc("limpio").set({Rol: "DRIVER", Nombre: "Sin clave"});

      await call(manageUserAccount, {action: "changeDriverPassword", userId: "driver-2", newPassword: "nueva123"}, ADMIN);

      const users = await db().collection("Usuarios").get();
      users.forEach((user) => {
        assert.equal("Contrasena" in user.data(), false, `${user.id} conserva Contrasena`);
        assert.equal("password" in user.data(), false, `${user.id} conserva password`);
      });
      assert.equal((await db().collection("Usuarios").doc("limpio").get()).data()?.["Nombre"], "Sin clave");
      assert.equal((await db().collection("_internal").doc("legacyUserPasswordsRemoved").get()).exists, true);
    });
  });

  describe("changeDriverPassword", () => {
    test("cambia la contraseña de un conductor", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");

      const result = await call<{success: boolean}>(
        manageUserAccount,
        {action: "changeDriverPassword", userId: "driver-2", newPassword: "nueva123"},
        ADMIN
      );

      assert.equal(result.success, true);
      assert.equal(await canSignIn("d2@stu.test", "nueva123"), true);
      assert.equal(await canSignIn("d2@stu.test", "inicial123"), false);
    });

    test("acepta el rol guardado como \"conductor\" en minúsculas", async () => {
      await seedAccount("driver-2", "d2@stu.test", "conductor");

      await call(manageUserAccount, {action: "changeDriverPassword", userId: "driver-2", newPassword: "nueva123"}, ADMIN);

      assert.equal(await canSignIn("d2@stu.test", "nueva123"), true);
    });

    test("no permite cambiar la contraseña de un administrador", async () => {
      await seedAccount("admin-2", "a2@stu.test", "ADMIN");

      await assertHttpsError(
        call(manageUserAccount, {action: "changeDriverPassword", userId: "admin-2", newPassword: "nueva123"}, ADMIN),
        "failed-precondition"
      );
      assert.equal(await canSignIn("a2@stu.test", "inicial123"), true);
    });

    test("exige una contraseña de al menos 6 caracteres", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");

      for (const newPassword of ["12345", "", undefined, 123456]) {
        await assertHttpsError(
          call(manageUserAccount, {action: "changeDriverPassword", userId: "driver-2", newPassword}, ADMIN),
          "invalid-argument"
        );
      }
      assert.equal(await canSignIn("d2@stu.test", "inicial123"), true);
    });

    test("devuelve un error interno si el conductor no tiene cuenta de Auth", async () => {
      await db().collection("Usuarios").doc("sin-auth").set({Rol: "DRIVER"});

      await assertHttpsError(
        call(manageUserAccount, {action: "changeDriverPassword", userId: "sin-auth", newPassword: "nueva123"}, ADMIN),
        "internal"
      );
    });
  });

  describe("deleteUser", () => {
    test("elimina a un conductor, su asignación y libera el bus", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");
      await db().collection("Asignaciones").doc("driver-2").set({idBus: "bus-7", idConductor: "driver-2"});
      await db().collection("Buses").doc("bus-7").set({placa: "ABC123", routeId: "ruta-1", driverId: "driver-2"});

      const result = await call<{success: boolean}>(manageUserAccount, {action: "deleteUser", userId: "driver-2"}, ADMIN);

      assert.equal(result.success, true);
      assert.equal(await authUserExists("driver-2"), false);
      assert.equal((await db().collection("Usuarios").doc("driver-2").get()).exists, false);
      assert.equal((await db().collection("Asignaciones").doc("driver-2").get()).exists, false);
      const bus = (await db().collection("Buses").doc("bus-7").get()).data();
      assert.equal(bus?.["placa"], "ABC123");
      assert.equal(bus?.["routeId"], "");
      assert.equal(bus?.["driverId"], "");
    });

    test("elimina a un conductor sin asignación", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");

      await call(manageUserAccount, {action: "deleteUser", userId: "driver-2"}, ADMIN);

      assert.equal(await authUserExists("driver-2"), false);
      assert.equal((await db().collection("Usuarios").doc("driver-2").get()).exists, false);
    });

    test("nadie puede eliminar su propia cuenta", async () => {
      await seedAccount(ADMIN.uid, "admin1@stu.test", "ADMIN");
      await seedAccount("admin-2", "a2@stu.test", "ADMIN");

      await assertHttpsError(
        call(manageUserAccount, {action: "deleteUser", userId: ADMIN.uid}, ADMIN),
        "failed-precondition",
        "propia cuenta"
      );
      assert.equal(await authUserExists(ADMIN.uid), true);
    });

    test("informa cuando el perfil existe pero no su cuenta de Auth", async () => {
      await db().collection("Usuarios").doc("sin-auth").set({Rol: "DRIVER"});

      await assertHttpsError(call(manageUserAccount, {action: "deleteUser", userId: "sin-auth"}, ADMIN), "not-found");
      assert.equal((await db().collection("Usuarios").doc("sin-auth").get()).data()?.["Rol"], "DRIVER");
    });

    test("la cuenta de administrador protegida no se elimina", async () => {
      await seedAccount("protegido", PROTECTED_ADMIN_EMAIL, "ADMIN");
      await seedAccount("admin-2", "a2@stu.test", "ADMIN");

      await assertHttpsError(
        call(manageUserAccount, {action: "deleteUser", userId: "protegido"}, ADMIN),
        "failed-precondition",
        "protegida"
      );
      assert.equal(await authUserExists("protegido"), true);
      assert.equal((await db().collection("Usuarios").doc("protegido").get()).data()?.["Rol"], "ADMIN");
    });

    test("la protección también aplica si el correo solo coincide en Usuarios y con otras mayúsculas", async () => {
      await admin.auth().createUser({uid: "protegido", email: "otro@stu.test", password: "inicial123"});
      await db().collection("Usuarios").doc("protegido").set({Rol: "DRIVER", Correo: ` ${PROTECTED_ADMIN_EMAIL.toUpperCase()} `});

      await assertHttpsError(
        call(manageUserAccount, {action: "deleteUser", userId: "protegido"}, ADMIN),
        "failed-precondition",
        "protegida"
      );
    });

    test("no se puede eliminar al último administrador", async () => {
      // Quien llama es administrador solo por claim: en Usuarios queda un único administrador.
      await seedAccount("unico-admin", "unico@stu.test", "admin");

      await assertHttpsError(
        call(manageUserAccount, {action: "deleteUser", userId: "unico-admin"}, ADMIN),
        "failed-precondition",
        "último administrador"
      );
      assert.equal(await authUserExists("unico-admin"), true);
      assert.equal((await db().collection("Usuarios").doc("unico-admin").get()).data()?.["Rol"], "admin");
    });

    test("sí se elimina a un administrador cuando queda otro", async () => {
      await seedAccount(ADMIN.uid, "admin1@stu.test", "ADMIN");
      await seedAccount("admin-2", "a2@stu.test", "ADMIN");

      await call(manageUserAccount, {action: "deleteUser", userId: "admin-2"}, ADMIN);

      assert.equal(await authUserExists("admin-2"), false);
      assert.equal((await db().collection("Usuarios").doc("admin-2").get()).exists, false);
      assert.equal((await db().collection("Usuarios").doc(ADMIN.uid).get()).exists, true);
    });

    test("si falla el borrado en Auth, el perfil recupera su rol original", async () => {
      await seedAccount("driver-2", "d2@stu.test", "DRIVER");
      mock.method(admin.auth(), "deleteUser", async () => {
        throw new Error("fallo simulado");
      });

      await assert.rejects(call(manageUserAccount, {action: "deleteUser", userId: "driver-2"}, ADMIN), /fallo simulado/);

      assert.equal((await db().collection("Usuarios").doc("driver-2").get()).data()?.["Rol"], "DRIVER");
      assert.equal(await authUserExists("driver-2"), true);
    });
  });
});

describe("generateRoutePath", () => {
  // Respuesta de OSRM en GeoJSON: pares [longitud, latitud].
  const osrmBody = {
    routes: [{geometry: {coordinates: [[-76.495, 3.93], [-76.495, 3.94]]}, distance: 1112, duration: 222}],
  };
  let osrmCalls: string[];

  /** Sustituye solo las llamadas a OSRM; el resto de peticiones sigue saliendo por la red real. */
  function stubOsrm(respond: () => Response): void {
    const realFetch = globalThis.fetch;
    mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = String(input);
      if (url.includes("router.project-osrm.org")) {
        osrmCalls.push(url);
        return respond();
      }
      return realFetch(input, init);
    });
  }

  async function seedRoute(stopIds: string[]): Promise<void> {
    await db().collection("Paradas").doc("p1").set({Nombre: "Parque", Latitud: 3.93, Longitud: -76.495});
    await db().collection("Paradas").doc("p2").set({Nombre: "Hospital", latitude: "3.94", longitude: "-76.495"});
    await db().collection("Paradas").doc("sin-coords").set({Nombre: "Rota"});
    await db().collection("Rutas").doc("ruta-1").set({Nombre: "Centro", ParadasOrdenadas: stopIds});
  }

  const routeData = async () => (await db().collection("Rutas").doc("ruta-1").get()).data() ?? {};

  beforeEach(() => {
    osrmCalls = [];
  });

  test("exige sesión de administrador y no toca la ruta ni consulta OSRM", async () => {
    stubOsrm(() => Response.json(osrmBody));
    await seedRoute(["p1", "p2"]);

    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}), "unauthenticated");
    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, DRIVER), "permission-denied");
    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, {uid: "desconocido"}), "permission-denied");
    assert.equal(osrmCalls.length, 0);
    assert.equal((await routeData())["Estado"], undefined);
  });

  test("acepta al administrador identificado por Usuarios.Rol", async () => {
    await db().collection("Usuarios").doc("admin-antiguo").set({Rol: "ADMIN"});
    await assertHttpsError(call(generateRoutePath, {routeId: "fantasma"}, {uid: "admin-antiguo"}), "not-found");
  });

  test("exige routeId", async () => {
    await assertHttpsError(call(generateRoutePath, {}, ADMIN), "invalid-argument");
    await assertHttpsError(call(generateRoutePath, {routeId: "   "}, ADMIN), "invalid-argument");
  });

  test("informa cuando la ruta no existe", async () => {
    await assertHttpsError(call(generateRoutePath, {routeId: "fantasma"}, ADMIN), "not-found");
  });

  test("la ruta necesita al menos dos paradas", async () => {
    stubOsrm(() => Response.json(osrmBody));
    await seedRoute(["p1"]);

    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, ADMIN), "failed-precondition");
    assert.equal(osrmCalls.length, 0);
    assert.equal((await routeData())["Estado"], undefined);
  });

  // BUG conocido: la función guarda `Camino` como arreglo de arreglos y Firestore lo rechaza
  // ("Nested arrays are not allowed"), así que hoy nunca termina con éxito. El panel no la usa:
  // genera el trazado en el navegador y lo guarda como objetos {lat, lng}.
  const nestedArraysBug = {todo: "generateRoutePath guarda Camino como arreglos anidados y Firestore lo rechaza"};

  test("consulta OSRM en orden longitud,latitud y devuelve el trazado como [latitud, longitud]", nestedArraysBug, async () => {
    stubOsrm(() => Response.json(osrmBody));
    await seedRoute(["p1", "p2"]);

    const result = await call<{success: boolean; status: string; pathCoordinates: number[][]; pathMeta: {distance: number; duration: number}}>(
      generateRoutePath,
      {routeId: " ruta-1 "},
      ADMIN
    );

    assert.equal(osrmCalls.length, 1);
    assert.match(osrmCalls[0], /\/driving\/-76\.495,3\.93;-76\.495,3\.94\?/);
    assert.equal(result.success, true);
    assert.equal(result.status, "ready");
    assert.deepEqual(result.pathCoordinates, [[3.93, -76.495], [3.94, -76.495]]);
    assert.equal(result.pathMeta.distance, 1112);
    assert.equal(result.pathMeta.duration, 222);
    assert.equal((await routeData())["Estado"], "ready");
  });

  test("si OSRM falla, la ruta queda en estado de error", async () => {
    stubOsrm(() => new Response("caído", {status: 503}));
    await seedRoute(["p1", "p2"]);

    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, ADMIN), "internal", "503");

    const route = await routeData();
    assert.equal(route["Estado"], "error");
    assert.match(String(route["CaminoMeta"]?.["errorMessage"]), /503/);
  });

  test("si OSRM no devuelve geometría, la ruta queda en estado de error", async () => {
    stubOsrm(() => Response.json({routes: []}));
    await seedRoute(["p1", "p2"]);

    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, ADMIN), "internal", "geometría");
    assert.equal((await routeData())["Estado"], "error");
  });

  test("una parada inexistente o sin coordenadas detiene la generación", async () => {
    stubOsrm(() => Response.json(osrmBody));

    await seedRoute(["p1", "no-existe"]);
    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, ADMIN), "not-found", "no-existe");

    await seedRoute(["p1", "sin-coords"]);
    await assertHttpsError(call(generateRoutePath, {routeId: "ruta-1"}, ADMIN), "failed-precondition", "sin-coords");

    assert.equal(osrmCalls.length, 0);
    assert.equal((await routeData())["Estado"], "error");
  });
});

describe("calcularETA (trigger de ubicaciones_activas)", () => {
  // La función guarda ruta y bus en una caché en memoria: cada prueba usa identificadores propios.
  let sequence = 0;
  let busId: string;
  let routeId: string;

  async function seedRouteAndBus(): Promise<void> {
    await db().collection("Paradas").doc("p1").set({Nombre: "Parque", Latitud: 3.93, Longitud: -76.495});
    await db().collection("Paradas").doc("p2").set({Nombre: "Hospital", Latitud: 3.94, Longitud: -76.495});
    await db().collection("Paradas").doc("p3").set({Nombre: "Ciudadela", Latitud: 3.95, Longitud: -76.495});
    await db().collection("Rutas").doc(routeId).set({
      ParadasOrdenadas: ["p1", "p2", "p3"],
      Camino: Array.from({length: 21}, (_, i) => ({lat: 3.93 + i * 0.001, lng: -76.495})),
    });
    await db().collection("Buses").doc(busId).set({routeId});
  }

  /** Escribe (o borra) la ubicación activa y ejecuta el trigger con el documento resultante. */
  async function writeLocation(data: Record<string, unknown> | null): Promise<void> {
    const ref = db().collection("ubicaciones_activas").doc(busId);
    const before = await ref.get();
    if (data) {
      await ref.set(data);
    } else {
      await ref.delete();
    }
    const after = await ref.get();
    await calcularETA.run({params: {bus_id: busId}, data: {before, after}} as never);
  }

  const eta = async () => db().collection("ETA_Vehiculos").doc(busId).get();

  beforeEach(() => {
    sequence += 1;
    busId = `bus-eta-${sequence}`;
    routeId = `ruta-eta-${sequence}`;
  });

  test("calcula y guarda el ETA del bus hacia sus paradas pendientes", async () => {
    await seedRouteAndBus();
    const timestamp = admin.firestore.Timestamp.fromMillis(1_700_000_000_000);

    // Bus entre p1 y p2 rumbo norte: ~667 m hasta p2 y ~1.779 m hasta p3, a 5 m/s de referencia.
    await writeLocation({latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1, timestamp});

    const data = (await eta()).data();
    assert.ok(data, "no se escribió ETA_Vehiculos");
    assert.equal(data["busId"], busId);
    assert.equal(data["rutaId"], routeId);
    assert.equal(data["proximaParadaId"], "p2");
    assert.equal(data["proximaParadaNombre"], "Hospital");
    assert.equal(data["etaProximaParadaMin"], 3);
    assert.deepEqual(data["etasParadas"], {p2: 3, p3: 7});
    assert.equal(data["sentidoDeAvance"], true);
    // Se conserva la marca temporal del dispositivo para medir la latencia extremo a extremo.
    assert.equal(data["timestampUbicacion"].toMillis(), 1_700_000_000_000);
    assert.ok(data["calculadoEn"] instanceof admin.firestore.Timestamp);
  });

  test("no reescribe el documento si el ETA no cambió", async () => {
    await seedRouteAndBus();
    const location = {latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1};

    await writeLocation(location);
    const first = await eta();
    // Un metro más adelante: mismos minutos, no debe generar otra escritura.
    await writeLocation({...location, latitud: 3.93401});
    const second = await eta();

    assert.ok(first.updateTime);
    assert.ok(second.updateTime?.isEqual(first.updateTime));
  });

  test("actualiza el documento cuando el bus avanza a otra parada", async () => {
    await seedRouteAndBus();

    await writeLocation({latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1});
    await writeLocation({latitud: 3.944, longitud: -76.495, speed: 0, bearing: 1});

    assert.equal((await eta()).data()?.["proximaParadaId"], "p3");
  });

  test("al borrarse la ubicación activa se retira el ETA", async () => {
    await seedRouteAndBus();
    await writeLocation({latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1});
    assert.equal((await eta()).exists, true);

    await writeLocation(null);

    assert.equal((await eta()).exists, false);
  });

  test("ignora ubicaciones sin coordenadas válidas", async () => {
    await seedRouteAndBus();

    await writeLocation({latitud: "no es número", longitud: -76.495});

    assert.equal((await eta()).exists, false);
  });

  test("no calcula ETA para un bus sin ruta asignada", async () => {
    await db().collection("Buses").doc(busId).set({placa: "ABC123"});

    await writeLocation({latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1});

    assert.equal((await eta()).exists, false);
  });

  test("no calcula ETA si la ruta no tiene paradas", async () => {
    await db().collection("Rutas").doc(routeId).set({ParadasOrdenadas: []});
    await db().collection("Buses").doc(busId).set({routeId});

    await writeLocation({latitud: 3.934, longitud: -76.495, speed: 0, bearing: 1});

    assert.equal((await eta()).exists, false);
  });
});
