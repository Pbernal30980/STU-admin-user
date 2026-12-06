// Recorre la ruta sintética con geo fix (1 Hz): 6 m/s, 30 s de parada en las paradas 2-5,
// y un corte de conexión de 60 s (modo avión) a mitad del tramo 3-4.
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const osrm = JSON.parse(fs.readFileSync(path.join(__dirname, 'osrm.json'), 'utf8'));
const pts = osrm.routes[0].geometry.coordinates; // [lon, lat]
const R = 6371000, rad = (d) => d * Math.PI / 180;
const hav = (a, b) => { const dl = rad(b[1] - a[1]), dn = rad(b[0] - a[0]); const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]));
const total = cum[cum.length - 1];
const stopDist = osrm.waypoints.map((w) => { let best = 0, bd = 1e9; pts.forEach((p, i) => { const d = hav(p, w.location); if (d < bd) { bd = d; best = i; } }); return cum[best]; });
const at = (d) => { let i = cum.findIndex((c) => c >= d); if (i <= 0) return pts[0]; const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])]; };
const log = fs.createWriteStream(path.join(__dirname, 'inject.jsonl'), { flags: 'a' });
const ev = (o) => log.write(JSON.stringify({ t: Date.now(), ...o }) + '\n');
const adb = (...a) => { try { execFileSync('adb', ['-s', 'emulator-5554', ...a], { stdio: 'ignore' }); } catch (e) { ev({ err: String(e.message).slice(0, 80) }); } };
const fix = ([lon, lat], knots) => adb('emu', 'geo', 'fix', lon.toFixed(6), lat.toFixed(6), '1700', '8', knots.toFixed(1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const V = 6, DWELL = 30, CUT = 60, cutAt = (stopDist[2] + stopDist[3]) / 2;
(async () => {
  ev({ start: true, total, stopDist, V, DWELL, CUT, cutAt });
  let d = 0, next = 1, cutDone = false, cutEndT = null;
  ev({ stop: 0, arrive: true, d });
  for (let k = 0; k < 20; k++) { fix(at(0), 0); await sleep(1000); } // 20 s en la parada inicial
  ev({ stop: 0, depart: true });
  while (d < total) {
    d = Math.min(total, d + V);
    fix(at(d), V * 1.94384);
    if (!cutDone && d >= cutAt) { adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable'); ev({ cut: 'start', d }); cutDone = true; cutEndT = Date.now() + CUT * 1000; }
    if (cutEndT && Date.now() >= cutEndT) { adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'); ev({ cut: 'end', d }); cutEndT = null; }
    if (next < stopDist.length && d >= stopDist[next]) {
      ev({ stop: next, arrive: true, d });
      if (next < stopDist.length - 1) { for (let k = 0; k < DWELL; k++) { fix(at(d), 0); await sleep(1000); if (cutEndT && Date.now() >= cutEndT) { adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'); ev({ cut: 'end', d }); cutEndT = null; } } ev({ stop: next, depart: true }); }
      next++;
    }
    await sleep(1000);
  }
  for (let k = 0; k < 40; k++) { fix(at(total), 0); await sleep(1000); }
  ev({ end: true });
})();
