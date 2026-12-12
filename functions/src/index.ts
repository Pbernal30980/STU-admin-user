// Requiere el plan Blaze de Firebase para desplegarse (operando dentro de la cuota gratuita).
import { setGlobalOptions } from "firebase-functions";
import {onCall, onRequest, HttpsError} from "firebase-functions/v2/https";
import {onDocumentWritten} from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";
import {FieldValue} from "firebase-admin/firestore";
import {EtaStop, GeoPoint, computeEta, etaChanged, readPath} from "./eta";
import {firestoreRolFromRole, resolveRole, roleFromFirestoreRol, validateCreateAccount} from "./roles";

// 1. Inicializar el Admin SDK
admin.initializeApp();

// 2. Control de costos (Máximo 10 instancias concurrentes)
setGlobalOptions({ maxInstances: 10 });

type LogContext = Record<string, unknown>;

function writeStructuredLog(
  level: "info" | "error",
  message: string,
  context: LogContext = {}
): void {
  const entry = {
    service: "stu-functions",
    level,
    message,
    timestamp: new Date().toISOString(),
    ...context,
  };

  if (level === "error") {
    console.error(JSON.stringify(entry));
    return;
  }

  console.log(JSON.stringify(entry));
}

export const healthCheck = onRequest(async (request, response) => {
  writeStructuredLog("info", "Health check executed", {
    method: request.method,
    path: request.path,
  });

  response.status(200).json({
    status: "ok",
    service: "stu-functions",
    timestamp: new Date().toISOString(),
  });
});

// ----------------------------------------------------------------------------
// ETA (decisión 7): se calcula cuando cambia la ubicación activa y se guarda en
// ETA_Vehiculos/{bus_id}, un documento APARTE para no disparar la función en bucle.
// ----------------------------------------------------------------------------

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, {expiresAt: number; value: unknown}>();

/** Caché en memoria de la instancia: evita leer ruta, paradas y bus en cada ejecución. */
async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as T;
  }
  const value = await loader();
  // No se guardan resultados vacíos: un bus recién asignado a una ruta debe verse de inmediato.
  if (value !== null && value !== undefined && value !== "") {
    cache.set(key, {value, expiresAt: Date.now() + CACHE_TTL_MS});
  }
  return value;
}

interface RouteForEta {
  stops: EtaStop[];
  path: GeoPoint[];
}

async function loadBusRouteId(firestore: FirebaseFirestore.Firestore, busId: string): Promise<string> {
  return cached(`bus:${busId}`, async () => {
    const bus = await firestore.collection("Buses").doc(busId).get();
    const routeId = bus.data()?.["routeId"];
    return typeof routeId === "string" ? routeId : "";
  });
}

async function loadRouteForEta(firestore: FirebaseFirestore.Firestore, routeId: string): Promise<RouteForEta | null> {
  return cached(`route:${routeId}`, async () => {
    const routeSnap = await firestore.collection("Rutas").doc(routeId).get();
    if (!routeSnap.exists) return null;
    const routeData = routeSnap.data() ?? {};
    const stopIds = readStringArray(
      routeData["ParadasOrdenadas"] ?? routeData["Paradas"] ?? routeData["stopIdsOrdered"] ?? routeData["stops"]
    );
    if (!stopIds.length) return {stops: [], path: []};

    const refs = stopIds.map((id) => firestore.collection("Paradas").doc(id));
    const snaps = await firestore.getAll(...refs);
    const stops: EtaStop[] = [];
    snaps.forEach((snap, index) => {
      const data = snap.data();
      if (!data) return;
      const lat = readNumber(data["Latitud"] ?? data["latitude"] ?? data["latitud"]);
      const lng = readNumber(data["Longitud"] ?? data["longitude"] ?? data["longitud"]);
      if (lat === null || lng === null) return;
      const name = data["Nombre"] ?? data["name"] ?? data["nombre"];
      stops.push({id: stopIds[index], name: typeof name === "string" ? name : stopIds[index], lat, lng});
    });

    return {stops, path: readPath(routeData["Camino"] ?? routeData["pathCoordinates"])};
  });
}

export const calcularETA = onDocumentWritten(
  "ubicaciones_activas/{bus_id}",
  async (event) => {
    const busId = event.params.bus_id;
    const firestore = admin.firestore();
    const etaRef = firestore.collection("ETA_Vehiculos").doc(busId);

    const after = event.data?.after;
    // Fin del recorrido: la ubicación activa se borró → se retira también el ETA.
    if (!after || !after.exists) {
      await etaRef.delete();
      writeStructuredLog("info", "ETA removed", {busId});
      return;
    }

    const location = after.data() ?? {};
    const lat = readNumber(location["latitud"]);
    const lng = readNumber(location["longitud"]);
    if (lat === null || lng === null) return;

    try {
      const routeId = await loadBusRouteId(firestore, busId);
      const route = routeId ? await loadRouteForEta(firestore, routeId) : null;
      if (!route || !route.stops.length) {
        writeStructuredLog("info", "ETA skipped: bus without route or stops", {busId, routeId});
        return;
      }

      const result = computeEta(
        {lat, lng, speed: readNumber(location["speed"]) ?? 0, bearing: readNumber(location["bearing"]) ?? 0},
        route.stops,
        route.path
      );
      if (!result) return;

      const previous = await etaRef.get();
      if (!etaChanged(previous.data(), result, routeId)) {
        return; // Sin cambios relevantes: se evita una escritura.
      }

      await etaRef.set({
        busId,
        rutaId: routeId,
        proximaParadaId: result.nextStopId,
        proximaParadaNombre: result.nextStopName,
        etaProximaParadaMin: result.nextStopEtaMinutes,
        etasParadas: result.stopEtas,
        distanciaMetros: result.distanceMeters,
        velocidadUsadaMps: result.speedUsedMps,
        sentidoDeAvance: result.movingForward,
        // Marca temporal original del dispositivo, para medir la latencia extremo a extremo.
        timestampUbicacion: location["timestamp"] ?? null,
        calculadoEn: FieldValue.serverTimestamp(),
      });
    } catch (error) {
      writeStructuredLog("error", "ETA calculation failed", {
        busId,
        error: error instanceof Error ? error.message : "Error desconocido",
      });
    }
  }
);

type RoutePathPoint = [number, number];

interface GenerateRoutePathRequest {
  routeId?: string;
}

interface GenerateRoutePathResponse {
  success: boolean;
  routeId: string;
  status: string;
  pathCoordinates: RoutePathPoint[];
  pathMeta: {
    distance: number;
    duration: number;
    generatedAt: string;
  };
}

interface ManageUserAccountRequest {
  action?: string;
  userId?: string;
  newPassword?: string;
}

const protectedAdministratorEmail = "pedro.bernal@correounivalle.edu.co";

/**
 * Verifica que quien llama sea administrador: primero por custom claim y, durante la
 * transición, por el campo Usuarios.Rol.
 */
async function assertCallerIsAdmin(
  firestore: FirebaseFirestore.Firestore,
  auth: {uid: string; token: Record<string, unknown>} | undefined
): Promise<string> {
  if (!auth?.uid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesión para administrar usuarios.");
  }
  let role = resolveRole(auth.token["role"], undefined);
  if (!role) {
    const caller = await firestore.collection("Usuarios").doc(auth.uid).get();
    role = resolveRole(undefined, caller.data()?.["Rol"]);
  }
  if (role !== "admin") {
    throw new HttpsError("permission-denied", "Solo un administrador puede realizar esta operación.");
  }
  return auth.uid;
}

/**
 * RF-ADM-04: el administrador crea cuentas (conductores o administradores) con Admin SDK.
 * Crea el usuario en Auth, asigna el custom claim `role` y escribe Usuarios/{uid}.
 * Ninguna contraseña se guarda en Firestore.
 */
export const createUserAccount = onCall(async (request) => {
  const firestore = admin.firestore();
  const callerUid = await assertCallerIsAdmin(firestore, request.auth);

  const validation = validateCreateAccount(request.data);
  if ("error" in validation) {
    throw new HttpsError("invalid-argument", validation.error);
  }
  const {fullName, email, password, role} = validation.value;

  let uid: string;
  try {
    const created = await admin.auth().createUser({email, password, displayName: fullName});
    uid = created.uid;
  } catch (error) {
    if ((error as {code?: string}).code === "auth/email-already-exists") {
      throw new HttpsError("already-exists", "Ya existe una cuenta con ese correo.");
    }
    writeStructuredLog("error", "Auth user creation failed", {
      callerUid,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    throw new HttpsError("internal", "No se pudo crear la cuenta de autenticación.");
  }

  try {
    await admin.auth().setCustomUserClaims(uid, {role});
    await firestore.collection("Usuarios").doc(uid).set({
      Nombre: fullName,
      Correo: email,
      Rol: firestoreRolFromRole(role),
    });
  } catch (error) {
    // Deshacer: no dejar una cuenta de Auth sin perfil ni rol.
    await admin.auth().deleteUser(uid).catch(() => undefined);
    writeStructuredLog("error", "User profile creation failed, auth user rolled back", {
      callerUid,
      uid,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    throw new HttpsError("internal", "No se pudo completar la creación de la cuenta.");
  }

  writeStructuredLog("info", "User account created", {callerUid, uid, role});
  return {success: true, uid, email};
});

async function removeLegacyUserPasswords(
  firestore: FirebaseFirestore.Firestore
): Promise<void> {
  const markerRef = firestore.collection("_internal").doc("legacyUserPasswordsRemoved");
  if ((await markerRef.get()).exists) {
    return;
  }

  const users = await firestore.collection("Usuarios").get();
  let batch = firestore.batch();
  let batchSize = 0;
  let removedCount = 0;

  for (const user of users.docs) {
    const data = user.data();
    if (
      !Object.prototype.hasOwnProperty.call(data, "Contrasena") &&
      !Object.prototype.hasOwnProperty.call(data, "password")
    ) {
      continue;
    }

    batch.update(user.ref, {
      Contrasena: FieldValue.delete(),
      password: FieldValue.delete(),
    });
    batchSize += 1;
    removedCount += 1;

    if (batchSize === 450) {
      await batch.commit();
      batch = firestore.batch();
      batchSize = 0;
    }
  }

  if (batchSize > 0) {
    await batch.commit();
  }

  await markerRef.set({
    completedAt: FieldValue.serverTimestamp(),
  });
  writeStructuredLog("info", "Legacy user passwords removed from Firestore", {
    affectedUsers: removedCount,
  });
}

export const manageUserAccount = onCall<ManageUserAccountRequest>(
  async (request) => {
    const callerUid = request.auth?.uid;
    if (!callerUid) {
      throw new HttpsError("unauthenticated", "Debes iniciar sesión para administrar usuarios.");
    }

    const firestore = admin.firestore();
    await assertCallerIsAdmin(firestore, request.auth);

    const requestedUserId = request.data?.userId;
    const userId = typeof requestedUserId === "string" ? requestedUserId.trim() : "";
    if (!userId || userId.includes("/") || userId.length > 128) {
      throw new HttpsError("invalid-argument", "Se requiere un identificador de usuario válido.");
    }

    if (
      request.data?.action !== "changeDriverPassword" &&
      request.data?.action !== "deleteUser"
    ) {
      throw new HttpsError("invalid-argument", "La acción solicitada no es válida.");
    }

    try {
      await removeLegacyUserPasswords(firestore);
    } catch (error) {
      writeStructuredLog("error", "Legacy password cleanup failed", {
        action: request.data.action,
        callerUid,
        userId,
        error: error instanceof Error ? error.message : "Unknown error",
        code: (error as {code?: unknown}).code,
      });
      throw new HttpsError(
        "internal",
        "No se pudo completar la limpieza de credenciales heredadas. Revisa los permisos y logs de Cloud Functions."
      );
    }

    const userRef = firestore.collection("Usuarios").doc(userId);
    const userSnapshot = await userRef.get();
    if (!userSnapshot.exists) {
      throw new HttpsError("not-found", "No se encontró el usuario.");
    }

    const userData = userSnapshot.data() ?? {};
    const targetRole = typeof userData["Rol"] === "string" ?
      userData["Rol"].toUpperCase() : "";

    if (request.data?.action === "changeDriverPassword") {
      if (targetRole !== "DRIVER" && targetRole !== "CONDUCTOR") {
        throw new HttpsError("failed-precondition", "Solo se puede cambiar la contraseña de un conductor.");
      }

      const newPassword = request.data?.newPassword;
      if (typeof newPassword !== "string" || newPassword.length < 6) {
        throw new HttpsError("invalid-argument", "La contraseña debe tener al menos 6 caracteres.");
      }

      try {
        await admin.auth().updateUser(userId, {password: newPassword});
        await admin.auth().revokeRefreshTokens(userId);
        await userRef.update({
          Contrasena: FieldValue.delete(),
          password: FieldValue.delete(),
        });
      } catch (error) {
        writeStructuredLog("error", "Driver password update failed", {
          callerUid,
          userId,
          error: error instanceof Error ? error.message : "Unknown error",
          code: (error as {code?: unknown}).code,
        });
        throw new HttpsError(
          "internal",
          "No se pudo actualizar la contraseña del conductor. Revisa los logs de Cloud Functions."
        );
      }

      return {success: true};
    }

    if (request.data?.action !== "deleteUser") {
      throw new HttpsError("invalid-argument", "La acción solicitada no es válida.");
    }

    if (userId === callerUid) {
      throw new HttpsError("failed-precondition", "No puedes eliminar tu propia cuenta.");
    }

    let targetAuthUser;
    try {
      targetAuthUser = await admin.auth().getUser(userId);
    } catch (error) {
      if ((error as {code?: string}).code === "auth/user-not-found") {
        throw new HttpsError("not-found", "No existe la cuenta de autenticación de este usuario.");
      }
      throw error;
    }

    const targetEmails = [userData["Correo"], targetAuthUser.email]
      .filter((email): email is string => typeof email === "string")
      .map((email) => email.trim().toLowerCase());
    if (targetEmails.includes(protectedAdministratorEmail)) {
      throw new HttpsError("failed-precondition", "La cuenta de administrador protegida no se puede eliminar.");
    }

    const lockRef = firestore.collection("_internal").doc("adminAccountManagement");
    const deletionState = await firestore.runTransaction(async (transaction) => {
      await transaction.get(lockRef);
      const currentUser = await transaction.get(userRef);
      // Rol puede estar guardado como "ADMIN" o "admin".
      const administrators = await transaction.get(
        firestore.collection("Usuarios").where("Rol", "in", ["ADMIN", "admin", "Admin"])
      );

      if (!currentUser.exists) {
        throw new HttpsError("not-found", "No se encontró el usuario.");
      }

      const currentRole = currentUser.data()?.Rol;
      const isAdministrator = roleFromFirestoreRol(currentRole) === "admin";
      if (isAdministrator && administrators.size <= 1) {
        throw new HttpsError(
          "failed-precondition",
          "No se puede eliminar al último administrador."
        );
      }

      transaction.set(lockRef, {
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(userRef, {
        Rol: isAdministrator ? "ADMIN_DELETE_PENDING" : "USER_DELETE_PENDING",
      });
      return {isAdministrator, originalRole: currentRole};
    });

    try {
      await admin.auth().deleteUser(userId);
    } catch (error) {
      writeStructuredLog("error", "Authentication account deletion failed", {
        callerUid,
        userId,
        error: error instanceof Error ? error.message : "Unknown error",
        code: (error as {code?: unknown}).code,
      });
      await firestore.runTransaction(async (transaction) => {
        const currentUser = await transaction.get(userRef);
        const pendingRole = deletionState.isAdministrator ?
          "ADMIN_DELETE_PENDING" : "USER_DELETE_PENDING";
        if (currentUser.exists && currentUser.data()?.Rol === pendingRole) {
          transaction.update(userRef, {Rol: deletionState.originalRole});
        }
      });
      throw error;
    }

    const assignmentRef = firestore.collection("Asignaciones").doc(userId);
    try {
      await firestore.runTransaction(async (transaction) => {
        const assignment = await transaction.get(assignmentRef);
        let busRef: FirebaseFirestore.DocumentReference | undefined;
        let busExists = false;
        if (assignment.exists) {
          const busId = assignment.data()?.idBus;
          if (typeof busId === "string" && busId) {
            busRef = firestore.collection("Buses").doc(busId);
            busExists = (await transaction.get(busRef)).exists;
          }
        }

        transaction.delete(userRef);
        if (assignment.exists) {
          transaction.delete(assignmentRef);
        }
        if (busRef && busExists) {
          transaction.update(busRef, {
            routeId: "",
            driverId: "",
            updatedAt: new Date().toISOString(),
          });
        }
      });
    } catch (error) {
      writeStructuredLog("error", "Authentication account was deleted but Firestore cleanup failed", {
        userId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      throw new HttpsError(
        "internal",
        "Se eliminó la cuenta de autenticación, pero no se completó la limpieza de sus datos. Contacta al responsable de Firebase."
      );
    }

    return {success: true};
  }
);

/**
 * Normaliza un valor potencialmente iterable a un arreglo de IDs de texto.
 * @param value Valor de entrada desde Firestore.
 * @return Arreglo de cadenas válidas.
 */
function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0
  );
}

/**
 * Convierte un valor de Firestore a número, si es posible.
 * @param value Valor de entrada desde Firestore.
 * @return Número válido o null si no se pudo convertir.
 */
function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

/**
 * Convierte coordenadas GeoJSON [lng, lat] al formato Leaflet [lat, lng].
 * @param coordinates Coordenadas devueltas por OSRM.
 * @return Ruta en formato Leaflet.
 */
function mapGeoJsonToLeafletPath(coordinates: [number, number][]): RoutePathPoint[] {
  return coordinates.map(([longitude, latitude]) => [latitude, longitude]);
}

export const generateRoutePath = onCall<GenerateRoutePathRequest>(
  async (request): Promise<GenerateRoutePathResponse> => {
  // Solo un administrador puede recalcular y sobrescribir el trazado de una ruta.
  await assertCallerIsAdmin(admin.firestore(), request.auth);

  const routeId = request.data?.routeId?.trim();

  writeStructuredLog("info", "Route path generation requested", {
    routeId,
  });

  if (!routeId) {
    throw new HttpsError("invalid-argument", "Se requiere routeId.");
  }

  const firestore = admin.firestore();
  const routeRef = firestore.collection("Rutas").doc(routeId);
  const routeSnap = await routeRef.get();

  if (!routeSnap.exists) {
    throw new HttpsError("not-found", `No existe la ruta ${routeId}.`);
  }

  const routeData = routeSnap.data() ?? {};
  const orderedStopIds = readStringArray(
    routeData["ParadasOrdenadas"] ??
      routeData["Paradas"] ??
      routeData["stopIdsOrdered"] ??
      routeData["stops"]
  );

  if (orderedStopIds.length < 2) {
    throw new HttpsError("failed-precondition", "La ruta necesita al menos dos paradas ordenadas.");
  }

  await routeRef.update({
    Estado: "generating",
    ActualizadoEn: new Date().toISOString(),
  });

  try {
    const stopSnapshots = await Promise.all(
      orderedStopIds.map((stopId) => firestore.collection("Paradas").doc(stopId).get())
    );

    const stops = stopSnapshots.map((stopSnap, index) => {
      if (!stopSnap.exists) {
        throw new HttpsError("not-found", `No existe la parada ${orderedStopIds[index]}.`);
      }

      const stopData = stopSnap.data() ?? {};
      const latitude = readNumber(
        stopData["Latitud"] ?? stopData["latitude"] ?? stopData["Latitud"]
      );
      const longitude = readNumber(
        stopData["Longitud"] ?? stopData["longitude"] ?? stopData["Longitud"]
      );

      if (latitude === null || longitude === null) {
        throw new HttpsError(
          "failed-precondition",
          `La parada ${orderedStopIds[index]} no tiene coordenadas válidas.`
        );
      }

      return { latitude, longitude };
    });

    const coordinatesQuery = stops
      .map((stop) => `${stop.longitude},${stop.latitude}`)
      .join(";");

    const osrmUrl = `http://router.project-osrm.org/route/v1/driving/${coordinatesQuery}?overview=full&geometries=geojson`;
    const response = await globalThis.fetch(osrmUrl);

    if (!response.ok) {
      throw new HttpsError("internal", `OSRM respondió con estado ${response.status}.`);
    }

    const osrmData = await response.json() as {
      routes?: Array<{
        geometry?: { coordinates?: [number, number][] };
        distance?: number;
        duration?: number;
      }>;
    };

    const firstRoute = osrmData.routes?.[0];
    const osrmCoordinates = firstRoute?.geometry?.coordinates;

    if (!firstRoute || !Array.isArray(osrmCoordinates) || osrmCoordinates.length === 0) {
      throw new HttpsError("internal", "OSRM no devolvió una geometría válida.");
    }

    const pathCoordinates = mapGeoJsonToLeafletPath(osrmCoordinates);
    const pathMeta = {
      distance: firstRoute.distance ?? 0,
      duration: firstRoute.duration ?? 0,
      generatedAt: new Date().toISOString(),
    };

    await routeRef.update({
      // Firestore no admite arreglos anidados: se guarda como {lat, lng}, igual que el panel.
      Camino: pathCoordinates.map(([lat, lng]) => ({lat, lng})),
      CaminoMeta: pathMeta,
      Estado: "ready",
      ActualizadoEn: new Date().toISOString(),
    });

    writeStructuredLog("info", "Route path generation completed", {
      routeId,
      distance: pathMeta.distance,
      duration: pathMeta.duration,
    });

    return {
      success: true,
      routeId,
      status: "ready",
      pathCoordinates,
      pathMeta,
    };
  } catch (error) {
    await routeRef.update({
      Estado: "error",
      CaminoMeta: {
        distance: 0,
        duration: 0,
        generatedAt: new Date().toISOString(),
        errorMessage:
          error instanceof Error ? error.message : "Error desconocido al generar el recorrido.",
      },
      ActualizadoEn: new Date().toISOString(),
    });

    writeStructuredLog("error", "Route path generation failed", {
      routeId,
      error: error instanceof Error ? error.message : "Error desconocido al generar el recorrido.",
    });

    if (error instanceof HttpsError) {
      throw error;
    }

    throw new HttpsError(
      "internal",
      error instanceof Error ? error.message : "Error desconocido al generar el recorrido."
    );
  }
  }
);
