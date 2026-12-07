// Simula un bus recorriendo su ruta para demostraciones (por ejemplo, durante las encuestas de aceptación).
//
// El script inicia sesión como un conductor, lee su asignación, el trazado y las paradas de la ruta, y
// publica en ubicaciones_activas/{busId} una posición que avanza por el trazado. Las escrituras pasan por
// las reglas de seguridad igual que las de la aplicación del conductor. No crea historial de recorridos.
//
// Uso (desde la raíz del repositorio):
//   node scripts/simular-bus.mjs                 # proyecto publicado; pide correo y contraseña
//   node scripts/simular-bus.mjs --emulador      # emuladores locales (pruebas)
// Opciones:
//   --velocidad <m/s>   velocidad en movimiento (por defecto 5.5, cerca de la referencia del ETA)
//   --parada <s>        detención en cada parada intermedia (por defecto 20)
//   --terminal <s>      espera en la última parada antes de reiniciar el recorrido (por defecto 60)
//   --vueltas <n>       número de recorridos (por defecto, sin límite hasta Ctrl+C)
//   --duracion <s>      detiene la simulación después de ese tiempo
//   --forzar            publica aunque otro dispositivo esté transmitiendo con el mismo bus
// Ctrl+C detiene la simulación y retira el bus del mapa.
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, Timestamp, terminate,
} from 'firebase/firestore';

const PRODUCCION = {
  apiKey: 'AIzaSyAuXgP7H_mM11gWBqGu1TSivtADHtFSC5k',
  authDomain: 'stu-calima.firebaseapp.com',
  projectId: 'stu-calima',
  storageBucket: 'stu-calima.firebasestorage.app',
  messagingSenderId: '334031507348',
  appId: '1:334031507348:web:aadc8cb1cdaef624a14981',
};
const INTERVALO_MOVIMIENTO_MS = 5000; // política de muestreo de la app: 5 s en movimiento
const INTERVALO_DETENIDO_MS = 30000;  // y como máximo una posición cada 30 s detenido
const PAUSA_ENTRE_VUELTAS_MS = 30000; // el bus sale del mapa antes de volver a la primera parada

// ---------------------------------------------------------------------------------------------
// Argumentos
const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(`--${nombre}`);
  if (i < 0) return porDefecto;
  const v = Number(args[i + 1]);
  if (!Number.isFinite(v) || v <= 0) { console.error(`Valor inválido para --${nombre}`); process.exit(1); }
  return v;
};
const EMULADOR = args.includes('--emulador');
const FORZAR = args.includes('--forzar');
const VELOCIDAD = opcion('velocidad', 5.5);
const PARADA_S = opcion('parada', 20);
const TERMINAL_S = opcion('terminal', 60);
const VUELTAS = opcion('vueltas', Infinity);
const DURACION_S = opcion('duracion', Infinity);

// ---------------------------------------------------------------------------------------------
// Entrada de credenciales (la contraseña no se muestra ni se guarda)
function preguntar(texto, oculto = false) {
  return new Promise((resolve) => {
    process.stdout.write(texto);
    const stdin = process.stdin;
    let valor = '';
    if (!oculto || !stdin.isTTY) {
      stdin.resume(); stdin.setEncoding('utf8');
      stdin.once('data', (d) => { stdin.pause(); resolve(String(d).trim()); });
      return;
    }
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const alTeclear = (c) => {
      if (c === '\r' || c === '\n' || c === '\u0004') {
        stdin.setRawMode(false); stdin.pause(); stdin.off('data', alTeclear);
        process.stdout.write('\n'); resolve(valor);
      } else if (c === '\u0003') {
        process.stdout.write('\n'); process.exit(130);
      } else if (c === '\u0008' || c === '\u007f') {
        valor = valor.slice(0, -1);
      } else {
        valor += c;
      }
    };
    stdin.on('data', alTeclear);
  });
}

// ---------------------------------------------------------------------------------------------
// Geometría
const R = 6371000;
const rad = (g) => (g * Math.PI) / 180;
function distancia(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function rumbo(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const numero = (o, claves) => {
  for (const k of claves) {
    const v = typeof o?.[k] === 'string' ? Number(o[k]) : o?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
};

/** Trazado como lista de puntos con distancia acumulada. */
function prepararTrazado(camino) {
  const puntos = (Array.isArray(camino) ? camino : [])
    .map((p) => ({ lat: numero(p, ['lat', 'latitude', 'Latitud', 'latitud']), lng: numero(p, ['lng', 'longitude', 'Longitud', 'longitud']) }))
    .filter((p) => p.lat !== null && p.lng !== null);
  const acum = [0];
  for (let i = 1; i < puntos.length; i++) acum.push(acum[i - 1] + distancia(puntos[i - 1], puntos[i]));
  return { puntos, acum, total: acum[acum.length - 1] ?? 0 };
}

/** Punto y rumbo a una distancia d desde el inicio del trazado. */
function enTrazado(t, d) {
  const { puntos, acum } = t;
  let i = acum.findIndex((c) => c >= d);
  if (i <= 0) i = 1;
  if (i < 0 || i >= puntos.length) i = puntos.length - 1;
  const a = puntos[i - 1], b = puntos[i];
  const tramo = acum[i] - acum[i - 1] || 1;
  const f = Math.min(1, Math.max(0, (d - acum[i - 1]) / tramo));
  return { lat: a.lat + f * (b.lat - a.lat), lng: a.lng + f * (b.lng - a.lng), bearing: rumbo(a, b) };
}

/** Distancia sobre el trazado de cada parada (vértice más cercano, sin retroceder). */
function ubicarParadas(t, paradas) {
  let desde = 0;
  return paradas.map((p) => {
    let mejor = desde, md = Infinity;
    for (let i = desde; i < t.puntos.length; i++) {
      const dd = distancia(t.puntos[i], p);
      if (dd < md) { md = dd; mejor = i; }
    }
    desde = mejor;
    return { ...p, d: t.acum[mejor], separacion: md };
  });
}

// ---------------------------------------------------------------------------------------------
const app = initializeApp(EMULADOR ? { ...PRODUCCION, projectId: process.env.GCLOUD_PROJECT || 'demo-stu', apiKey: 'fake-api-key' } : PRODUCCION);
const auth = getAuth(app);
const db = getFirestore(app);
if (EMULADOR) {
  const [h, p] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  connectFirestoreEmulator(db, h, Number(p));
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`, { disableWarnings: true });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => new Date().toLocaleTimeString('es-CO', { hour12: false });
let detener = false;
let busId = null;
let uid = null;
let enviadas = 0;

async function retirarBus() {
  // Solo se retira lo que publicó esta simulación (nunca la ubicación de otro dispositivo).
  if (!busId || enviadas === 0) return;
  try { await deleteDoc(doc(db, 'ubicaciones_activas', busId)); console.log(`[${hora()}] Bus retirado del mapa.`); }
  catch (e) { console.error(`[${hora()}] No se pudo retirar el bus: ${e.code || e.message}`); }
}

async function publicar(pos, velocidad) {
  await setDoc(doc(db, 'ubicaciones_activas', busId), {
    latitud: pos.lat, longitud: pos.lng, timestamp: Timestamp.fromMillis(Date.now()),
    speed: velocidad, bearing: pos.bearing, accuracy: 5, source: 'simulacion',
    busId, driverId: uid,
  }, { merge: true });
  enviadas++;
}

/** Espera `segundos` en el punto dado, publicando con la política de detenido. */
async function detenerseEn(pos, segundos) {
  const fin = Date.now() + segundos * 1000;
  let proxima = Date.now();
  while (!detener && Date.now() < fin) {
    if (Date.now() >= proxima) { await publicar(pos, 0); proxima = Date.now() + INTERVALO_DETENIDO_MS; }
    await sleep(Math.min(1000, fin - Date.now()));
  }
}

async function principal() {
  console.log(EMULADOR ? 'Simulación contra los EMULADORES locales.' : 'Simulación contra el proyecto PUBLICADO (stu-calima).');
  const correo = process.env.SIM_CORREO || await preguntar('Correo del conductor de demostración: ');
  const clave = process.env.SIM_CLAVE || await preguntar('Contraseña: ', true);
  const cred = await signInWithEmailAndPassword(auth, correo, clave);
  uid = cred.user.uid;

  const asignacion = await getDoc(doc(db, 'Asignaciones', uid));
  if (!asignacion.exists()) throw new Error('Este conductor no tiene un bus asignado. Asígnelo desde el panel administrativo.');
  busId = asignacion.data().idBus;
  const bus = await getDoc(doc(db, 'Buses', busId));
  if (!bus.exists()) throw new Error(`No existe el bus ${busId}.`);
  const rutaId = bus.data().routeId || asignacion.data().idRuta;
  if (!bus.data().isActive) console.warn('Aviso: el bus está marcado como inactivo; la web de pasajeros no lo mostrará.');
  const ruta = await getDoc(doc(db, 'Rutas', rutaId));
  if (!ruta.exists()) throw new Error(`No existe la ruta ${rutaId}.`);

  const trazado = prepararTrazado(ruta.data().Camino ?? ruta.data().pathCoordinates);
  if (trazado.puntos.length < 2) throw new Error('La ruta no tiene trazado guardado. Genérelo desde el panel administrativo.');
  const ids = ruta.data().ParadasOrdenadas ?? ruta.data().Paradas ?? [];
  const paradas = [];
  for (const id of ids) {
    const p = await getDoc(doc(db, 'Paradas', id));
    const lat = numero(p.data(), ['Latitud', 'latitude', 'latitud']);
    const lng = numero(p.data(), ['Longitud', 'longitude', 'longitud']);
    if (p.exists() && lat !== null && lng !== null) paradas.push({ id, nombre: p.data().Nombre || id, lat, lng });
  }
  const enRuta = ubicarParadas(trazado, paradas);
  console.log(`Bus ${bus.data().plate || busId} · ruta "${ruta.data().Nombre || rutaId}" · ${(trazado.total / 1000).toFixed(2)} km · ${enRuta.length} paradas`);
  console.log(`Velocidad ${VELOCIDAD} m/s (${(VELOCIDAD * 3.6).toFixed(1)} km/h) · ${PARADA_S} s por parada · ${TERMINAL_S} s en la terminal`);

  // ¿Otro dispositivo está transmitiendo con este bus?
  const actual = await getDoc(doc(db, 'ubicaciones_activas', busId));
  const ts = actual.exists() ? actual.data().timestamp?.toMillis?.() : null;
  if (ts && Date.now() - ts < 120000 && actual.data().driverId !== uid && !FORZAR) {
    throw new Error('Otro dispositivo está transmitiendo con este bus ahora mismo. Deténgalo primero (o use --forzar).');
  }

  const fin = Date.now() + DURACION_S * 1000;
  setTimeout(() => { detener = true; }, Number.isFinite(DURACION_S) ? DURACION_S * 1000 : 2 ** 31 - 1).unref();
  console.log('Simulando. Ctrl+C para detener y retirar el bus del mapa.\n');

  for (let vuelta = 1; vuelta <= VUELTAS && !detener; vuelta++) {
    console.log(`[${hora()}] Vuelta ${vuelta}: salida desde ${enRuta[0]?.nombre ?? 'el inicio'}`);
    let d = 0;
    let siguiente = 1; // índice de la próxima parada (la 0 es la salida)
    let proximoEnvio = 0;
    await detenerseEn(enTrazado(trazado, 0), Math.min(PARADA_S, 10));
    while (!detener && d < trazado.total) {
      d = Math.min(trazado.total, d + VELOCIDAD);
      const pos = enTrazado(trazado, d);
      if (Date.now() >= proximoEnvio) { await publicar(pos, VELOCIDAD); proximoEnvio = Date.now() + INTERVALO_MOVIMIENTO_MS; }
      if (siguiente < enRuta.length && d >= enRuta[siguiente].d) {
        const ultima = siguiente === enRuta.length - 1;
        console.log(`[${hora()}] Parada ${siguiente + 1}/${enRuta.length}: ${enRuta[siguiente].nombre}`);
        await detenerseEn(pos, ultima ? TERMINAL_S : PARADA_S);
        proximoEnvio = 0;
        siguiente++;
      }
      await sleep(1000);
      if (Date.now() >= fin) detener = true;
    }
    if (!detener && vuelta < VUELTAS) {
      await retirarBus();
      console.log(`[${hora()}] Fin de la vuelta ${vuelta}. Nueva salida en ${PAUSA_ENTRE_VUELTAS_MS / 1000} s.`);
      await sleep(PAUSA_ENTRE_VUELTAS_MS);
    }
  }
}

process.on('SIGINT', () => { if (!detener) { detener = true; console.log('\nDeteniendo...'); } });

principal()
  .catch((e) => {
    const credenciales = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'];
    console.error(credenciales.includes(e.code) ? 'Error: correo o contraseña incorrectos.' : `Error: ${e.code ? e.code + ' — ' : ''}${e.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await retirarBus();
    console.log(`Posiciones publicadas: ${enviadas}.`);
    await terminate(db);
    process.exit();
  });
