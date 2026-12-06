// Semilla de la prueba de simulación: solo contra los emuladores locales (no toca producción).
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
const path = require('path');
const admin = require(path.resolve('C:/Users/pbern/Documents/Universidad/TrabajoDeGrado/STU-admin-user/functions/node_modules/firebase-admin'));
const fs = require('fs');

admin.initializeApp({ projectId: 'stu-calima' });
const db = admin.firestore();
const osrm = JSON.parse(fs.readFileSync(path.join(__dirname, 'osrm.json'), 'utf8'));

const STOP_NAMES = ['Entrada sur', 'Carrera 7 con Calle 8', 'Parque principal', 'Carrera 7 con Calle 16', 'Calle 22', 'Barrio norte'];

async function main() {
  const email = 'conductor.sim@stu.test';
  const password = 'SimPrueba-2026';
  let user;
  try { user = await admin.auth().getUserByEmail(email); }
  catch { user = await admin.auth().createUser({ email, password, displayName: 'Conductor Simulación' }); }
  await admin.auth().setCustomUserClaims(user.uid, { role: 'conductor' });
  const uid = user.uid;

  const stopIds = osrm.waypoints.map((_, i) => `sim-parada-${i + 1}`);
  const batch = db.batch();
  osrm.waypoints.forEach((w, i) => {
    batch.set(db.doc(`Paradas/${stopIds[i]}`), {
      id: stopIds[i], Nombre: STOP_NAMES[i], Latitud: w.location[1], Longitud: w.location[0],
      BarrioId: 'sim', Orden: i + 1, TiempoEstimado: 0, routeId: 'sim-ruta',
    });
  });
  batch.set(db.doc('Rutas/sim-ruta'), {
    id: 'sim-ruta', Nombre: 'Ruta de simulación', Descripcion: 'Prueba de simulación (mock locations)',
    HoraInicio: '06:00', HoraFin: '22:00', Activa: true, Estado: 'ready',
    ParadasOrdenadas: stopIds,
    Camino: osrm.routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
  });
  batch.set(db.doc('Buses/sim-bus'), {
    plate: 'SIM-001', routeId: 'sim-ruta', driverId: uid, isActive: true, capacity: 30, model: 'Buseta', year: 2020,
  });
  batch.set(db.doc(`Usuarios/${uid}`), { Nombre: 'Conductor Simulación', Correo: email, Rol: 'DRIVER', status: 'ACTIVE' });
  batch.set(db.doc(`Asignaciones/${uid}`), { idConductor: uid, idRuta: 'sim-ruta', idBus: 'sim-bus', isActive: true });
  await batch.commit();
  console.log(JSON.stringify({ uid, stops: stopIds.length, pathPoints: osrm.routes[0].geometry.coordinates.length }));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
