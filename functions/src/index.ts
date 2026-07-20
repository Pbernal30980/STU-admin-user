// Paused: this route-generation backend path requires a paid cloud plan and is kept intact for future reactivation.
import { setGlobalOptions } from "firebase-functions";
import {onCall, HttpsError} from "firebase-functions/v2/https";
import {onDocumentUpdated} from "firebase-functions/v2/firestore";
import * as admin from "firebase-admin";

// 1. Inicializar el Admin SDK
admin.initializeApp();

// 2. Control de costos (Máximo 10 instancias concurrentes)
setGlobalOptions({ maxInstances: 10 });

/**
 * Calcula la distancia usando la fórmula de Haversine.
 * @param {number} lat1 Latitud inicial del bus.
 * @param {number} lon1 Longitud inicial del bus.
 * @param {number} lat2 Latitud de la parada destino.
 * @param {number} lon2 Longitud de la parada destino.
 * @return {number} Distancia resultante en kilómetros.
 */
function calcularDistanciaHaversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const r = 6371; // Radio de la Tierra en km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return r * c;
}

export const calcularETAOnUpdate = onDocumentUpdated(
  "ubicaciones_activas/{bus_id}",
  async (event) => {
    if (!event.data) return null;

    const dataAnterior = event.data.before.data();
    const dataNueva = event.data.after.data();

    // BLOQUEO DE LOOP INFINITO
    if (
      dataAnterior.latitud === dataNueva.latitud &&
      dataAnterior.longitud === dataNueva.longitud
    ) {
      return null;
    }

    try {
      const latBus = dataNueva.latitud;
      const lonBus = dataNueva.longitud;

      // Parada estática para pruebas (Calima El Darién)
      const latParada = 3.9332;
      const lonParada = -76.4951;

      const distanciaKm = calcularDistanciaHaversine(
        latBus,
        lonBus,
        latParada,
        lonParada
      );

      const velocidadPromedioKmh = 20;
      const tiempoEnHoras = distanciaKm / velocidadPromedioKmh;
      const tiempoEnMinutos = Math.round(tiempoEnHoras * 60);

      console.log(
        `[Bus ${event.params.bus_id}] ` +
        `Distancia: ${distanciaKm.toFixed(2)}km ` +
        `| ETA calculado (estático): ${tiempoEnMinutos} min`
      );

      // Deshabilitado: El cálculo de ETA ahora se realiza en el frontend (user-web)
      // de forma más dinámica y precisa usando la ruta completa.
      /*
      return event.data.after.ref.update({
        eta_proxima_parada: tiempoEnMinutos,
        distancia_metros: Math.round(distanciaKm * 1000),
        ultima_actualizacion_eta: admin.firestore.FieldValue.serverTimestamp(),
      });
      */
      return null;
    } catch (error) {
      console.error("Error crítico calculando el ETA:", error);
      return null;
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
  const routeId = request.data?.routeId?.trim();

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
      Camino: pathCoordinates,
      CaminoMeta: pathMeta,
      Estado: "ready",
      ActualizadoEn: new Date().toISOString(),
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
