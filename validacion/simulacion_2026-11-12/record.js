// Registra ubicaciones_activas/sim-bus y ETA_Vehiculos/sim-bus del emulador (con hora de recepción).
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
const path = require('path'); const fs = require('fs');
const admin = require(path.resolve('C:/Users/pbern/Documents/Universidad/TrabajoDeGrado/STU-admin-user/functions/node_modules/firebase-admin'));
admin.initializeApp({ projectId: 'stu-calima' });
const db = admin.firestore();
const out = fs.createWriteStream(path.join(__dirname, 'record.jsonl'), { flags: 'a' });
const ser = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x && x._seconds !== undefined ? x._seconds * 1000 + Math.round(x._nanoseconds / 1e6) : x)));
for (const col of ['ubicaciones_activas', 'ETA_Vehiculos']) {
  db.doc(`${col}/sim-bus`).onSnapshot((s) => out.write(JSON.stringify({ col, t: Date.now(), exists: s.exists, data: s.exists ? ser(s.data()) : null }) + '\n'));
}
console.log('recording');
