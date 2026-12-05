import {test} from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ETA_PARAMS,
  EtaStop,
  computeEta,
  effectiveSpeedMps,
  etaChanged,
  haversineMeters,
  readPath,
} from "./eta";

// Ruta recta sur → norte de ~2,2 km en Calima El Darién, con 3 paradas.
const stops: EtaStop[] = [
  {id: "p1", name: "Parque", lat: 3.9300, lng: -76.4950},
  {id: "p2", name: "Hospital", lat: 3.9400, lng: -76.4950},
  {id: "p3", name: "Ciudadela", lat: 3.9500, lng: -76.4950},
];
const path = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
  .map((i) => ({lat: 3.9300 + i * 0.001, lng: -76.4950}));

test("haversine: 0,01° de latitud son ~1.112 m", () => {
  const d = haversineMeters({lat: 3.93, lng: -76.495}, {lat: 3.94, lng: -76.495});
  assert.ok(Math.abs(d - 1112) < 5, `distancia ${d}`);
});

test("velocidad efectiva: baja velocidad usa la de referencia; alta se mezcla", () => {
  assert.equal(effectiveSpeedMps(0), DEFAULT_ETA_PARAMS.fallbackSpeedMps);
  assert.equal(effectiveSpeedMps(1.5), DEFAULT_ETA_PARAMS.fallbackSpeedMps);
  assert.ok(Math.abs(effectiveSpeedMps(10) - (10 * 0.3 + 5 * 0.7)) < 1e-9);
});

test("bus rumbo norte entre p1 y p2: siguiente parada p2 y ETA a las pendientes", () => {
  const eta = computeEta({lat: 3.9350, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p2");
  assert.equal(eta.movingForward, true);
  // ~556 m a 5 m/s = 111 s + 30 s de permanencia = 141 s → 2 min
  assert.ok(Math.abs(eta.distanceMeters - 556) < 10, `distancia ${eta.distanceMeters}`);
  assert.equal(eta.nextStopEtaMinutes, 2);
  // p3: ~1.668 m / 5 = 334 s + 2 × 30 s = 394 s → 7 min
  assert.deepEqual(Object.keys(eta.stopEtas), ["p2", "p3"]);
  assert.equal(eta.stopEtas["p3"], 7);
});

test("bus rumbo sur que acaba de pasar p2: siguiente parada p1 y sentido inverso", () => {
  const eta = computeEta({lat: 3.9398, lng: -76.4950, speed: 0, bearing: 180}, stops, path);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p1");
  assert.equal(eta.movingForward, false);
  assert.deepEqual(Object.keys(eta.stopEtas), ["p1"]);
});

// Regresión: pasada la mitad del tramo la parada más cercana es la que el bus tiene delante,
// y no debe saltarse (antes anunciaba p3 y dejaba a p2 sin ETA).
test("bus rumbo norte a 220 m de p2: la siguiente parada sigue siendo p2", () => {
  const eta = computeEta({lat: 3.9380, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p2");
  assert.equal(eta.movingForward, true);
  assert.deepEqual(Object.keys(eta.stopEtas), ["p2", "p3"]);
  // ~222 m a 5 m/s = 44 s + 30 s de permanencia = 74 s → 1 min
  assert.equal(eta.nextStopEtaMinutes, 1);
});

test("bus rumbo norte que acaba de pasar p2: la siguiente parada es p3", () => {
  const eta = computeEta({lat: 3.9403, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p3");
  assert.deepEqual(Object.keys(eta.stopEtas), ["p3"]);
});

test("la siguiente parada no cambia de golpe al cruzar la mitad del tramo", () => {
  const before = computeEta({lat: 3.93499, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  const after = computeEta({lat: 3.93501, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.equal(before?.nextStopId, "p2");
  assert.equal(after?.nextStopId, "p2");
});

test("bus rumbo sur que aún no llega a p2: p2 sigue pendiente, en sentido inverso", () => {
  const eta = computeEta({lat: 3.9402, lng: -76.4950, speed: 0, bearing: 180}, stops, path);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p2");
  assert.equal(eta.movingForward, false);
  assert.deepEqual(Object.keys(eta.stopEtas), ["p2", "p1"]);
});

test("en la última parada rumbo norte no quedan más paradas; rumbo sur se regresa por la ruta", () => {
  const arriving = computeEta({lat: 3.9499, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.equal(arriving?.nextStopId, "p3");
  assert.equal(arriving?.movingForward, true);

  const returning = computeEta({lat: 3.9490, lng: -76.4950, speed: 0, bearing: 180}, stops, path);
  assert.equal(returning?.nextStopId, "p2");
  assert.equal(returning?.movingForward, false);
  assert.deepEqual(Object.keys(returning?.stopEtas ?? {}), ["p2", "p1"]);
});

test("sin rumbo fiable se asume el orden de la ruta", () => {
  const eta = computeEta({lat: 3.9380, lng: -76.4950, speed: 0, bearing: Number.NaN}, stops, path);
  assert.equal(eta?.nextStopId, "p2");
  assert.equal(eta?.movingForward, true);
});

test("sin trazado usa la secuencia de paradas", () => {
  const eta = computeEta({lat: 3.9350, lng: -76.4950, speed: 0, bearing: 1}, stops, []);
  assert.ok(eta);
  assert.equal(eta.nextStopId, "p2");
  assert.ok(eta.distanceMeters > 0);
});

test("sin paradas devuelve null", () => {
  assert.equal(computeEta({lat: 3.93, lng: -76.49, speed: 0, bearing: 0}, [], path), null);
});

test("ETA mínimo de 1 minuto", () => {
  const eta = computeEta({lat: 3.9400, lng: -76.4950, speed: 0, bearing: 0}, stops, path);
  assert.ok(eta);
  Object.values(eta.stopEtas).forEach((minutes) => assert.ok(minutes >= 1));
});

test("readPath acepta objetos {lat,lng} y pares [lat,lng]", () => {
  assert.deepEqual(readPath([{lat: 1, lng: 2}, [3, 4], {latitude: "5", longitude: "6"}, {x: 1}, null]), [
    {lat: 1, lng: 2}, {lat: 3, lng: 4}, {lat: 5, lng: 6},
  ]);
  assert.deepEqual(readPath("no es lista"), []);
});

test("etaChanged solo detecta cambios relevantes", () => {
  const eta = computeEta({lat: 3.9350, lng: -76.4950, speed: 0, bearing: 1}, stops, path);
  assert.ok(eta);
  const stored = {
    rutaId: "r1",
    proximaParadaId: eta.nextStopId,
    etaProximaParadaMin: eta.nextStopEtaMinutes,
    etasParadas: {...eta.stopEtas},
  };
  assert.equal(etaChanged(undefined, eta, "r1"), true);
  assert.equal(etaChanged(stored, eta, "r1"), false);
  assert.equal(etaChanged(stored, eta, "r2"), true);
  assert.equal(etaChanged({...stored, etaProximaParadaMin: 99}, eta, "r1"), true);
  assert.equal(etaChanged({...stored, etasParadas: {p2: 2}}, eta, "r1"), true);
});
