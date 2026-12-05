/**
 * Pruebas de firestore.rules contra el emulador de Firestore.
 *
 * Se ejecutan con `npm run test:rules` (levanta el emulador y lo apaga al terminar).
 * Cada prueba parte de una base vacía y de los datos mínimos sembrados en `seed()`.
 */
import { after, before, beforeEach, describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, deleteDoc, doc, getDoc, setDoc, setLogLevel, updateDoc } from 'firebase/firestore';

const RULES_PATH = fileURLToPath(new URL('../../firestore.rules', import.meta.url));

// Identidades usadas en las pruebas.
const ADMIN = 'admin-claim'; // administrador con custom claim
const DRIVER = 'driver-claim'; // conductor con custom claim, asignado a bus-1
const OTHER_DRIVER = 'driver-otro'; // conductor con claim, asignado a bus-2
const LEGACY_ADMIN = 'admin-legacy'; // sin claim, Usuarios.Rol = "ADMIN"
const LEGACY_DRIVER = 'driver-legacy'; // sin claim, Usuarios.Rol = "DRIVER", asignado a bus-3
const NO_ROLE = 'sin-rol'; // autenticado, sin claim ni documento en Usuarios

let testEnv;

const asAdmin = () => testEnv.authenticatedContext(ADMIN, { role: 'admin' }).firestore();
const asDriver = () => testEnv.authenticatedContext(DRIVER, { role: 'conductor' }).firestore();
const asOtherDriver = () => testEnv.authenticatedContext(OTHER_DRIVER, { role: 'conductor' }).firestore();
const asLegacyAdmin = () => testEnv.authenticatedContext(LEGACY_ADMIN).firestore();
const asLegacyDriver = () => testEnv.authenticatedContext(LEGACY_DRIVER).firestore();
const asNoRole = () => testEnv.authenticatedContext(NO_ROLE).firestore();
const asAnonymous = () => testEnv.unauthenticatedContext().firestore();

/** Escribe documentos saltándose las reglas (preparación de datos). */
async function seed(documents) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [path, data] of Object.entries(documents)) {
      await setDoc(doc(db, path), data);
    }
  });
}

const validLocation = (busId, driverId, extra = {}) => ({
  latitud: 3.93,
  longitud: -76.48,
  timestamp: Timestamp.now(),
  speed: 4.2,
  bearing: 90,
  accuracy: 5,
  busId,
  driverId,
  ...extra,
});

const validTrip = (busId, conductorId, extra = {}) => ({
  busId,
  conductorId,
  rutaId: 'ruta-1',
  inicio: Timestamp.now(),
  estado: 'activo',
  ...extra,
});

const validBatch = (size = 3, extra = {}) => ({
  indice: 0,
  cantidad: size,
  puntos: Array.from({ length: size }, (_, i) => ({ lat: 3.93 + i * 0.001, lng: -76.48, t: i })),
  ...extra,
});

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Falta el emulador de Firestore: ejecuta estas pruebas con `npm run test:rules`.');
  }
  // Los rechazos esperados no deben llenar la salida de avisos PERMISSION_DENIED.
  setLogLevel('silent');
  testEnv = await initializeTestEnvironment({
    // Proyecto propio para no mezclar datos con las pruebas de Cloud Functions.
    projectId: 'demo-stu-rules',
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed({
    [`Usuarios/${ADMIN}`]: { Nombre: 'Admin', Correo: 'admin@stu.test', Rol: 'ADMIN' },
    [`Usuarios/${DRIVER}`]: { Nombre: 'Conductor', Correo: 'driver@stu.test', Rol: 'DRIVER' },
    [`Usuarios/${OTHER_DRIVER}`]: { Nombre: 'Otro', Correo: 'otro@stu.test', Rol: 'DRIVER' },
    [`Usuarios/${LEGACY_ADMIN}`]: { Nombre: 'Admin antiguo', Correo: 'legacy@stu.test', Rol: 'ADMIN' },
    [`Usuarios/${LEGACY_DRIVER}`]: { Nombre: 'Conductor antiguo', Correo: 'legacyd@stu.test', Rol: 'DRIVER' },
    [`Asignaciones/${DRIVER}`]: { idBus: 'bus-1', idConductor: DRIVER },
    [`Asignaciones/${OTHER_DRIVER}`]: { idBus: 'bus-2', idConductor: OTHER_DRIVER },
    [`Asignaciones/${LEGACY_DRIVER}`]: { idBus: 'bus-3', idConductor: LEGACY_DRIVER },
    'Rutas/ruta-1': { Nombre: 'Ruta Centro' },
    'Paradas/parada-1': { Nombre: 'Parque' },
    'Buses/bus-1': { placa: 'ABC123' },
    'Barrios/barrio-1': { Nombre: 'Centro' },
  });
});

describe('Catálogos públicos (Rutas, Paradas, Buses, Barrios)', () => {
  const catalogs = [
    ['Rutas', 'ruta-1'],
    ['Paradas', 'parada-1'],
    ['Buses', 'bus-1'],
    ['Barrios', 'barrio-1'],
  ];

  for (const [collection, id] of catalogs) {
    test(`${collection}: cualquiera lee, incluso sin sesión`, async () => {
      await assertSucceeds(getDoc(doc(asAnonymous(), collection, id)));
    });

    test(`${collection}: un anónimo no puede escribir`, async () => {
      await assertFails(setDoc(doc(asAnonymous(), collection, 'nuevo'), { Nombre: 'x' }));
      await assertFails(updateDoc(doc(asAnonymous(), collection, id), { Nombre: 'x' }));
      await assertFails(deleteDoc(doc(asAnonymous(), collection, id)));
    });

    test(`${collection}: un conductor no puede escribir`, async () => {
      await assertFails(setDoc(doc(asDriver(), collection, 'nuevo'), { Nombre: 'x' }));
      await assertFails(updateDoc(doc(asDriver(), collection, id), { Nombre: 'x' }));
      await assertFails(deleteDoc(doc(asDriver(), collection, id)));
    });

    test(`${collection}: un administrador crea, edita y elimina`, async () => {
      await assertSucceeds(setDoc(doc(asAdmin(), collection, 'nuevo'), { Nombre: 'x' }));
      await assertSucceeds(updateDoc(doc(asAdmin(), collection, id), { Nombre: 'y' }));
      await assertSucceeds(deleteDoc(doc(asAdmin(), collection, id)));
    });
  }
});

describe('Resolución del rol (claim y transición por Usuarios.Rol)', () => {
  test('sin claim, Usuarios.Rol = "ADMIN" otorga permisos de administrador', async () => {
    await assertSucceeds(setDoc(doc(asLegacyAdmin(), 'Rutas', 'nueva'), { Nombre: 'x' }));
  });

  test('el rol guardado se compara sin distinguir mayúsculas', async () => {
    await seed({ [`Usuarios/${LEGACY_ADMIN}`]: { Rol: 'admin' } });
    await assertSucceeds(setDoc(doc(asLegacyAdmin(), 'Rutas', 'nueva'), { Nombre: 'x' }));
  });

  test('sin claim, Usuarios.Rol = "DRIVER" no es administrador', async () => {
    await assertFails(setDoc(doc(asLegacyDriver(), 'Rutas', 'nueva'), { Nombre: 'x' }));
  });

  test('el claim tiene prioridad sobre Usuarios.Rol', async () => {
    // Claim de conductor aunque el documento diga ADMIN: no debe poder administrar.
    const db = testEnv.authenticatedContext(LEGACY_ADMIN, { role: 'conductor' }).firestore();
    await assertFails(setDoc(doc(db, 'Rutas', 'nueva'), { Nombre: 'x' }));
  });

  test('una cuenta sin claim ni documento en Usuarios no tiene ningún rol', async () => {
    await assertFails(setDoc(doc(asNoRole(), 'Rutas', 'nueva'), { Nombre: 'x' }));
    await assertFails(setDoc(doc(asNoRole(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-1', NO_ROLE)));
  });

  test('un rol pendiente de eliminación no conserva permisos', async () => {
    await seed({ [`Usuarios/${LEGACY_ADMIN}`]: { Rol: 'ADMIN_DELETE_PENDING' } });
    await assertFails(setDoc(doc(asLegacyAdmin(), 'Rutas', 'nueva'), { Nombre: 'x' }));
  });
});

describe('Usuarios', () => {
  test('cada usuario lee su propio perfil', async () => {
    await assertSucceeds(getDoc(doc(asDriver(), 'Usuarios', DRIVER)));
  });

  test('un conductor no lee el perfil de otro usuario', async () => {
    await assertFails(getDoc(doc(asDriver(), 'Usuarios', OTHER_DRIVER)));
    await assertFails(getDoc(doc(asDriver(), 'Usuarios', ADMIN)));
  });

  test('un anónimo no lee perfiles', async () => {
    await assertFails(getDoc(doc(asAnonymous(), 'Usuarios', DRIVER)));
  });

  test('el administrador lee cualquier perfil', async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), 'Usuarios', DRIVER)));
  });

  test('el administrador crea perfiles', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'Usuarios', 'nuevo'), { Nombre: 'Ana', Rol: 'DRIVER' }));
  });

  test('nunca se aceptan contraseñas en Firestore, ni siquiera de un administrador', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'Usuarios', 'nuevo'), { Nombre: 'Ana', Rol: 'DRIVER', Contrasena: '123456' }));
    await assertFails(setDoc(doc(asAdmin(), 'Usuarios', 'nuevo'), { Nombre: 'Ana', Rol: 'DRIVER', password: '123456' }));
    await assertFails(updateDoc(doc(asAdmin(), 'Usuarios', DRIVER), { Contrasena: '123456' }));
  });

  test('un conductor no puede crearse un perfil de administrador', async () => {
    await assertFails(setDoc(doc(asNoRole(), 'Usuarios', NO_ROLE), { Nombre: 'Intruso', Rol: 'ADMIN' }));
    await assertFails(setDoc(doc(asDriver(), 'Usuarios', 'otro-uid'), { Nombre: 'Intruso', Rol: 'ADMIN' }));
  });

  test('un conductor no puede cambiar su propio rol ni sus datos', async () => {
    await assertFails(updateDoc(doc(asDriver(), 'Usuarios', DRIVER), { Rol: 'ADMIN' }));
    await assertFails(updateDoc(doc(asLegacyDriver(), 'Usuarios', LEGACY_DRIVER), { Rol: 'ADMIN' }));
    await assertFails(updateDoc(doc(asDriver(), 'Usuarios', DRIVER), { Nombre: 'Otro nombre' }));
  });

  test('el administrador edita a un conductor', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'Usuarios', DRIVER), { Nombre: 'Nuevo nombre' }));
  });

  test('no se puede degradar a un administrador', async () => {
    await assertFails(updateDoc(doc(asAdmin(), 'Usuarios', LEGACY_ADMIN), { Rol: 'DRIVER' }));
  });

  test('sí se puede editar a un administrador manteniendo su rol', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'Usuarios', LEGACY_ADMIN), { Nombre: 'Renombrado' }));
  });

  test('nadie elimina perfiles desde el cliente (solo la Cloud Function)', async () => {
    await assertFails(deleteDoc(doc(asAdmin(), 'Usuarios', DRIVER)));
    await assertFails(deleteDoc(doc(asDriver(), 'Usuarios', DRIVER)));
  });
});

describe('Asignaciones', () => {
  test('el conductor lee su propia asignación', async () => {
    await assertSucceeds(getDoc(doc(asDriver(), 'Asignaciones', DRIVER)));
  });

  test('el conductor no lee la asignación de otro', async () => {
    await assertFails(getDoc(doc(asDriver(), 'Asignaciones', OTHER_DRIVER)));
  });

  test('un anónimo no lee asignaciones', async () => {
    await assertFails(getDoc(doc(asAnonymous(), 'Asignaciones', DRIVER)));
  });

  test('el conductor no puede asignarse otro bus', async () => {
    await assertFails(setDoc(doc(asDriver(), 'Asignaciones', DRIVER), { idBus: 'bus-2', idConductor: DRIVER }));
    await assertFails(deleteDoc(doc(asDriver(), 'Asignaciones', DRIVER)));
  });

  test('el administrador gestiona las asignaciones', async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), 'Asignaciones', DRIVER)));
    await assertSucceeds(setDoc(doc(asAdmin(), 'Asignaciones', DRIVER), { idBus: 'bus-9', idConductor: DRIVER }));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'Asignaciones', OTHER_DRIVER)));
  });
});

describe('ubicaciones_activas', () => {
  test('el pasajero anónimo lee la ubicación', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    await assertSucceeds(getDoc(doc(asAnonymous(), 'ubicaciones_activas', 'bus-1')));
  });

  test('el conductor asignado publica la ubicación de su bus', async () => {
    await assertSucceeds(setDoc(doc(asDriver(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-1', DRIVER)));
  });

  test('un conductor en transición (sin claim) también puede publicar', async () => {
    await assertSucceeds(
      setDoc(doc(asLegacyDriver(), 'ubicaciones_activas', 'bus-3'), validLocation('bus-3', LEGACY_DRIVER))
    );
  });

  test('un conductor no publica la ubicación de un bus que no tiene asignado', async () => {
    await assertFails(setDoc(doc(asDriver(), 'ubicaciones_activas', 'bus-2'), validLocation('bus-2', DRIVER)));
  });

  test('no se puede publicar a nombre de otro conductor', async () => {
    await assertFails(setDoc(doc(asDriver(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-1', OTHER_DRIVER)));
  });

  test('el busId del documento debe coincidir con su identificador', async () => {
    await assertFails(setDoc(doc(asDriver(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-2', DRIVER)));
  });

  test('un anónimo o un administrador no publican ubicaciones', async () => {
    await assertFails(setDoc(doc(asAnonymous(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-1', DRIVER)));
    await assertFails(setDoc(doc(asAdmin(), 'ubicaciones_activas', 'bus-1'), validLocation('bus-1', ADMIN)));
  });

  test('se rechazan coordenadas fuera de rango o con tipo incorrecto', async () => {
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { latitud: 90.1 })));
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { latitud: -90.1 })));
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { longitud: 180.1 })));
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { longitud: '-76.48' })));
  });

  test('se aceptan los valores límite de las coordenadas', async () => {
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertSucceeds(setDoc(ref, validLocation('bus-1', DRIVER, { latitud: 90, longitud: -180 })));
  });

  test('la marca temporal debe ser un timestamp de Firestore', async () => {
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { timestamp: Date.now() })));
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { timestamp: '2026-01-01T00:00:00Z' })));
  });

  test('se rechazan campos no previstos y documentos incompletos', async () => {
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertFails(setDoc(ref, validLocation('bus-1', DRIVER, { rutaId: 'ruta-1' })));
    const { timestamp: _omitido, ...sinTimestamp } = validLocation('bus-1', DRIVER);
    await assertFails(setDoc(ref, sinTimestamp));
  });

  test('el conductor asignado actualiza la ubicación', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertSucceeds(updateDoc(ref, { latitud: 3.94, timestamp: Timestamp.now() }));
  });

  test('una actualización no puede dejar datos inválidos ni cambiar de conductor', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    const ref = doc(asDriver(), 'ubicaciones_activas', 'bus-1');
    await assertFails(updateDoc(ref, { latitud: 200 }));
    await assertFails(updateDoc(ref, { driverId: OTHER_DRIVER }));
    await assertFails(updateDoc(ref, { rutaId: 'ruta-1' }));
  });

  test('otro conductor no puede modificar ni retirar la ubicación', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    const ref = doc(asOtherDriver(), 'ubicaciones_activas', 'bus-1');
    await assertFails(updateDoc(ref, { latitud: 3.94 }));
    await assertFails(deleteDoc(ref));
  });

  test('al terminar, la retira quien la publicó', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    await assertSucceeds(deleteDoc(doc(asDriver(), 'ubicaciones_activas', 'bus-1')));
  });

  test('un administrador puede retirar una ubicación; un anónimo no', async () => {
    await seed({ 'ubicaciones_activas/bus-1': validLocation('bus-1', DRIVER) });
    await assertFails(deleteDoc(doc(asAnonymous(), 'ubicaciones_activas', 'bus-1')));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'ubicaciones_activas', 'bus-1')));
  });
});

describe('ETA_Vehiculos', () => {
  test('lectura pública', async () => {
    await seed({ 'ETA_Vehiculos/bus-1': { busId: 'bus-1', etaProximaParadaMin: 3 } });
    await assertSucceeds(getDoc(doc(asAnonymous(), 'ETA_Vehiculos', 'bus-1')));
  });

  test('ningún cliente escribe: solo la Cloud Function', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'ETA_Vehiculos', 'bus-1'), { etaProximaParadaMin: 1 }));
    await assertFails(setDoc(doc(asDriver(), 'ETA_Vehiculos', 'bus-1'), { etaProximaParadaMin: 1 }));
    await assertFails(setDoc(doc(asAnonymous(), 'ETA_Vehiculos', 'bus-1'), { etaProximaParadaMin: 1 }));
  });
});

describe('Historial_Recorridos', () => {
  const closing = () => ({ fin: Timestamp.now(), totalPuntos: 120, estado: 'finalizado' });

  test('el conductor asignado abre un recorrido', async () => {
    await assertSucceeds(setDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1'), validTrip('bus-1', DRIVER)));
  });

  test('no se abre un recorrido a nombre de otro conductor ni en un bus ajeno', async () => {
    await assertFails(setDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1'), validTrip('bus-1', OTHER_DRIVER)));
    await assertFails(setDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1'), validTrip('bus-2', DRIVER)));
  });

  test('un recorrido nuevo debe empezar activo y sin campos adicionales', async () => {
    const ref = doc(asDriver(), 'Historial_Recorridos', 'rec-1');
    await assertFails(setDoc(ref, validTrip('bus-1', DRIVER, { estado: 'finalizado' })));
    await assertFails(setDoc(ref, validTrip('bus-1', DRIVER, { totalPuntos: 5 })));
    await assertFails(setDoc(ref, validTrip('bus-1', DRIVER, { inicio: Date.now() })));
  });

  test('un administrador o un anónimo no abren recorridos', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'Historial_Recorridos', 'rec-1'), validTrip('bus-1', ADMIN)));
    await assertFails(setDoc(doc(asAnonymous(), 'Historial_Recorridos', 'rec-1'), validTrip('bus-1', DRIVER)));
  });

  test('lo leen su conductor y el administrador, no otro conductor ni un anónimo', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    await assertSucceeds(getDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1')));
    await assertSucceeds(getDoc(doc(asAdmin(), 'Historial_Recorridos', 'rec-1')));
    await assertFails(getDoc(doc(asOtherDriver(), 'Historial_Recorridos', 'rec-1')));
    await assertFails(getDoc(doc(asAnonymous(), 'Historial_Recorridos', 'rec-1')));
  });

  test('el conductor cierra su recorrido', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    await assertSucceeds(updateDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1'), closing()));
  });

  test('la única modificación permitida es el cierre', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    const ref = doc(asDriver(), 'Historial_Recorridos', 'rec-1');
    await assertFails(updateDoc(ref, { ...closing(), rutaId: 'ruta-2' }));
    await assertFails(updateDoc(ref, { ...closing(), estado: 'activo' }));
    await assertFails(updateDoc(ref, { ...closing(), totalPuntos: 12.5 }));
    await assertFails(updateDoc(ref, { rutaId: 'ruta-2' }));
  });

  test('un recorrido finalizado ya no se modifica', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER, { ...closing() }) });
    await assertFails(updateDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1'), closing()));
  });

  test('otro conductor no cierra un recorrido ajeno', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    await assertFails(updateDoc(doc(asOtherDriver(), 'Historial_Recorridos', 'rec-1'), closing()));
  });

  test('el historial no se elimina', async () => {
    await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    await assertFails(deleteDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1')));
    await assertFails(deleteDoc(doc(asAdmin(), 'Historial_Recorridos', 'rec-1')));
  });

  describe('Puntos_GPS', () => {
    const batchPath = ['Historial_Recorridos', 'rec-1', 'Puntos_GPS', 'lote-0'];

    beforeEach(async () => {
      await seed({ 'Historial_Recorridos/rec-1': validTrip('bus-1', DRIVER) });
    });

    test('el conductor del recorrido guarda un lote de puntos', async () => {
      await assertSucceeds(setDoc(doc(asDriver(), ...batchPath), validBatch()));
    });

    test('otro conductor o un anónimo no guardan lotes en un recorrido ajeno', async () => {
      await assertFails(setDoc(doc(asOtherDriver(), ...batchPath), validBatch()));
      await assertFails(setDoc(doc(asAnonymous(), ...batchPath), validBatch()));
    });

    test('un lote admite entre 1 y 60 puntos', async () => {
      await assertSucceeds(setDoc(doc(asDriver(), ...batchPath), validBatch(60)));
      await assertFails(setDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1', 'Puntos_GPS', 'lote-1'), validBatch(61)));
      await assertFails(setDoc(doc(asDriver(), 'Historial_Recorridos', 'rec-1', 'Puntos_GPS', 'lote-2'), validBatch(0)));
    });

    test('la cantidad declarada debe coincidir con los puntos enviados', async () => {
      await assertFails(setDoc(doc(asDriver(), ...batchPath), validBatch(3, { cantidad: 5 })));
    });

    test('se rechazan campos no previstos o con tipo incorrecto', async () => {
      await assertFails(setDoc(doc(asDriver(), ...batchPath), validBatch(3, { extra: true })));
      await assertFails(setDoc(doc(asDriver(), ...batchPath), validBatch(3, { indice: '0' })));
      await assertFails(setDoc(doc(asDriver(), ...batchPath), validBatch(3, { puntos: 'no es lista', cantidad: 11 })));
    });

    test('los lotes son inmutables', async () => {
      await seed({ 'Historial_Recorridos/rec-1/Puntos_GPS/lote-0': validBatch() });
      await assertFails(updateDoc(doc(asDriver(), ...batchPath), { indice: 1 }));
      await assertFails(deleteDoc(doc(asDriver(), ...batchPath)));
      await assertFails(deleteDoc(doc(asAdmin(), ...batchPath)));
    });

    test('los leen el conductor del recorrido y el administrador', async () => {
      await seed({ 'Historial_Recorridos/rec-1/Puntos_GPS/lote-0': validBatch() });
      await assertSucceeds(getDoc(doc(asDriver(), ...batchPath)));
      await assertSucceeds(getDoc(doc(asAdmin(), ...batchPath)));
      await assertFails(getDoc(doc(asOtherDriver(), ...batchPath)));
      await assertFails(getDoc(doc(asAnonymous(), ...batchPath)));
    });
  });
});

describe('Notificaciones', () => {
  test('el administrador las lee, crea y elimina', async () => {
    await seed({ 'Notificaciones/n-1': { mensaje: 'Ruta creada' } });
    await assertSucceeds(getDoc(doc(asAdmin(), 'Notificaciones', 'n-1')));
    await assertSucceeds(setDoc(doc(asAdmin(), 'Notificaciones', 'n-2'), { mensaje: 'Parada creada' }));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'Notificaciones', 'n-1')));
  });

  test('una notificación no se edita', async () => {
    await seed({ 'Notificaciones/n-1': { mensaje: 'Ruta creada' } });
    await assertFails(updateDoc(doc(asAdmin(), 'Notificaciones', 'n-1'), { mensaje: 'Alterada' }));
  });

  test('un conductor o un anónimo no acceden a las notificaciones', async () => {
    await seed({ 'Notificaciones/n-1': { mensaje: 'Ruta creada' } });
    await assertFails(getDoc(doc(asDriver(), 'Notificaciones', 'n-1')));
    await assertFails(getDoc(doc(asAnonymous(), 'Notificaciones', 'n-1')));
    await assertFails(setDoc(doc(asDriver(), 'Notificaciones', 'n-2'), { mensaje: 'x' }));
  });
});

describe('Colecciones no declaradas', () => {
  test('todo lo que no tiene regla queda cerrado, incluso para el administrador', async () => {
    await seed({ '_internal/adminAccountManagement': { updatedAt: 'x' } });
    await assertFails(getDoc(doc(asAdmin(), '_internal', 'adminAccountManagement')));
    await assertFails(setDoc(doc(asAdmin(), '_internal', 'adminAccountManagement'), { updatedAt: 'y' }));
    await assertFails(setDoc(doc(asAdmin(), 'ColeccionNueva', 'doc'), { a: 1 }));
    await assertFails(getDoc(doc(asAnonymous(), 'ColeccionNueva', 'doc')));
  });
});
