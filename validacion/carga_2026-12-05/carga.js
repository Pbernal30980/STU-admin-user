// Prueba de carga sobre los emuladores locales de Firestore y Authentication (no toca producción).
//
// Reproduce el patrón de uso real:
// - Cada bus es un conductor autenticado (claim `conductor` y asignación a su bus) que escribe
//   ubicaciones_activas/{busId} cada 5 s con el SDK cliente, de modo que las reglas de seguridad
//   se evalúan en cada escritura, como en la aplicación del conductor.
// - Cada pasajero es un cliente anónimo que escucha la colección completa ubicaciones_activas,
//   como la web del pasajero.
// Para cada posición se mide la latencia de escritura (hasta la confirmación del servidor) y la
// latencia de entrega (desde la emisión hasta que el listener de cada pasajero la recibe).
//
// Uso (desde la raíz del repositorio):
//   npx -y firebase-tools@latest emulators:exec --only firestore,auth --project demo-stu "node validacion/carga_2026-12-05/carga.js"
// Escenarios adicionales: variable ESCENARIOS='[{"buses":50,"pasajeros":50}]' y SALIDA=<archivo>.json
const path = require('path');
const fs = require('fs');
const { monitorEventLoopDelay } = require('perf_hooks');
const admin = require(path.resolve(__dirname, '../../functions/node_modules/firebase-admin'));
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = require('firebase/auth');
const {
  getFirestore, connectFirestoreEmulator, doc, setDoc, collection, onSnapshot, Timestamp, terminate,
} = require('firebase/firestore');

const PROJECT = 'demo-stu';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const [FS_IP, FS_PORT] = FS_HOST.split(':');
const INTERVALO_MS = 5000;      // intervalo de envío en movimiento (Capítulo 5)
const DURACION_MS = 90000;      // duración medida de cada escenario
const CALENTAMIENTO_MS = 15000; // se descarta el inicio, mientras se abren las conexiones
const ESCENARIOS = process.env.ESCENARIOS ? JSON.parse(process.env.ESCENARIOS) : [
  { buses: 1, pasajeros: 10 },
  { buses: 5, pasajeros: 50 },
  { buses: 20, pasajeros: 100 },
  { buses: 50, pasajeros: 200 },
];
const SALIDA = process.env.SALIDA || 'resultados.json';
const CLAVE = 'CargaPrueba-2026'; // solo existe en el emulador local

admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nApp = 0;
const nuevaApp = () => initializeApp({ projectId: PROJECT, apiKey: 'fake-api-key', authDomain: 'localhost' }, `app-${nApp++}`);

function percentil(v, p) {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}
const resumen = (v) => ({
  n: v.length, p50: percentil(v, 50), p95: percentil(v, 95), p99: percentil(v, 99),
  max: v.length ? Math.max(...v) : null,
  hasta5s: v.length ? +(100 * v.filter((x) => x <= 5000).length / v.length).toFixed(2) : null,
});

async function limpiarFirestore() {
  const r = await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  if (!r.ok) throw new Error(`no se pudo limpiar Firestore: ${r.status}`);
}

async function sembrar(nBuses) {
  const uids = [];
  for (let i = 0; i < nBuses; i++) {
    const email = `conductor.carga${i}@stu.test`;
    let u;
    try { u = await admin.auth().getUserByEmail(email); } catch { u = await admin.auth().createUser({ email, password: CLAVE }); }
    await admin.auth().setCustomUserClaims(u.uid, { role: 'conductor' });
    uids.push(u.uid);
  }
  const lote = db.batch();
  uids.forEach((uid, i) => {
    const busId = `bus-carga-${i}`;
    lote.set(db.doc(`Buses/${busId}`), { plate: `CAR-${String(i).padStart(3, '0')}`, routeId: 'ruta-carga', driverId: uid, isActive: true });
    lote.set(db.doc(`Usuarios/${uid}`), { Nombre: `Conductor ${i}`, Rol: 'DRIVER', status: 'ACTIVE' });
    lote.set(db.doc(`Asignaciones/${uid}`), { idConductor: uid, idRuta: 'ruta-carga', idBus: busId, isActive: true });
  });
  await lote.commit();
  return uids;
}

async function escenario({ buses, pasajeros }) {
  await limpiarFirestore();
  const uids = await sembrar(buses);

  // Pasajeros anónimos escuchando la colección completa.
  const entregas = [];
  let entregasMedidas = 0;
  const appsPasajeros = [];
  const desuscribir = [];
  let inicioMedicion = Infinity;
  let finMedicion = Infinity;
  for (let p = 0; p < pasajeros; p++) {
    const app = nuevaApp();
    const fsdb = getFirestore(app);
    connectFirestoreEmulator(fsdb, FS_IP, Number(FS_PORT));
    appsPasajeros.push({ app, fsdb });
    desuscribir.push(onSnapshot(collection(fsdb, 'ubicaciones_activas'), (snap) => {
      if (snap.metadata.fromCache) return;
      const ahora = Date.now();
      for (const c of snap.docChanges()) {
        if (c.type === 'removed') continue;
        const ts = c.doc.data().timestamp;
        if (!ts) continue;
        const emitido = ts.toMillis();
        if (emitido < inicioMedicion || emitido >= finMedicion) continue;
        entregas.push(ahora - emitido);
        entregasMedidas++;
      }
    }, (e) => console.error('listener', e.code)));
  }

  // Conductores autenticados.
  const conductores = [];
  for (let i = 0; i < buses; i++) {
    const app = nuevaApp();
    const auth = getAuth(app);
    connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
    await signInWithEmailAndPassword(auth, `conductor.carga${i}@stu.test`, CLAVE);
    const fsdb = getFirestore(app);
    connectFirestoreEmulator(fsdb, FS_IP, Number(FS_PORT));
    conductores.push({ app, fsdb, uid: uids[i], busId: `bus-carga-${i}` });
  }

  const escrituras = [];
  let enviadas = 0, rechazadas = 0, medidasEnviadas = 0, medidasConfirmadas = 0;
  const lag = monitorEventLoopDelay({ resolution: 20 });
  const t0 = Date.now();
  inicioMedicion = t0 + CALENTAMIENTO_MS;
  finMedicion = t0 + CALENTAMIENTO_MS + DURACION_MS;
  let lat0 = 3.9300, lng0 = -76.4950;

  const temporizadores = conductores.map((c, i) => {
    const enviar = () => {
      const emitido = Date.now();
      if (emitido >= finMedicion) return;
      const medida = emitido >= inicioMedicion;
      enviadas++; if (medida) medidasEnviadas++;
      setDoc(doc(c.fsdb, 'ubicaciones_activas', c.busId), {
        latitud: lat0 + i * 1e-4 + Math.random() * 1e-4, longitud: lng0 + Math.random() * 1e-4,
        timestamp: Timestamp.fromMillis(emitido), speed: 5, bearing: 0, accuracy: 5,
        source: 'carga', busId: c.busId, driverId: c.uid,
      }, { merge: true })
        .then(() => { if (medida) { medidasConfirmadas++; escrituras.push(Date.now() - emitido); } })
        .catch((e) => { rechazadas++; if (rechazadas < 4) console.error('escritura', e.code); });
    };
    // Fase aleatoria: los buses no transmiten sincronizados.
    const h = { intervalo: null };
    h.inicio = setTimeout(() => { enviar(); h.intervalo = setInterval(enviar, INTERVALO_MS); }, Math.random() * INTERVALO_MS);
    return h;
  });

  await sleep(CALENTAMIENTO_MS);
  lag.enable();
  await sleep(DURACION_MS);
  lag.disable();
  temporizadores.forEach((h) => { clearTimeout(h.inicio); clearInterval(h.intervalo); });
  await sleep(10000); // margen para que lleguen las últimas entregas

  const esperadas = medidasConfirmadas * pasajeros;
  const r = {
    buses, pasajeros, duracion_s: DURACION_MS / 1000,
    escrituras: { enviadas_total: enviadas, medidas_enviadas: medidasEnviadas, medidas_confirmadas: medidasConfirmadas, rechazadas, latencia_ms: resumen(escrituras) },
    entregas: { esperadas, recibidas: entregasMedidas, porcentaje: esperadas ? +(100 * entregasMedidas / esperadas).toFixed(2) : null, latencia_ms: resumen(entregas) },
    lecturas_por_minuto: Math.round(entregasMedidas / (DURACION_MS / 60000)),
    retardo_bucle_generador_ms: { p50: +(lag.percentile(50) / 1e6).toFixed(1), p99: +(lag.percentile(99) / 1e6).toFixed(1), max: +(lag.max / 1e6).toFixed(1) },
  };

  desuscribir.forEach((u) => u());
  for (const x of [...appsPasajeros, ...conductores]) { await terminate(x.fsdb); await deleteApp(x.app); }
  return r;
}

(async () => {
  const resultados = { fecha: new Date().toISOString(), node: process.version, intervalo_ms: INTERVALO_MS, calentamiento_ms: CALENTAMIENTO_MS, escenarios: [] };
  for (const e of ESCENARIOS) {
    console.log(`Escenario: ${e.buses} buses, ${e.pasajeros} pasajeros...`);
    const r = await escenario(e);
    console.log(JSON.stringify(r));
    resultados.escenarios.push(r);
  }
  fs.writeFileSync(path.join(__dirname, SALIDA), JSON.stringify(resultados, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
