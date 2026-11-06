# Modelo de datos: diseño vs. implementación

Este documento relaciona las colecciones del modelo de datos del anteproyecto con las colecciones
implementadas en Cloud Firestore (proyecto `stu-calima`). Los nombres implementados **no se
renombraron** a propósito: el cambio exigiría modificar en simultáneo la app del conductor, la
Cloud Function de ETA, la web del pasajero, el panel administrativo y las reglas de seguridad,
y dejaría desconectadas las versiones ya instaladas, sin aportar beneficio funcional.

## Mapeo de colecciones

| Modelo de datos (anteproyecto) | Implementación en Firestore | Observación |
|---|---|---|
| `Rutas` | `Rutas` | Coincide. Incluye `ParadasOrdenadas` y el trazado `Camino`. |
| `Paradas` | `Paradas` | Coincide. |
| `Buses` | `Buses` | Coincide. `routeId` indica la ruta que cubre el bus. |
| `Conductores` | `Usuarios` (con `Rol = "DRIVER"`) + `Asignaciones/{uid}` | Integrado en `Usuarios`. El identificador del conductor es el `uid` de Firebase Auth (`conductor_id = uid`). `Asignaciones` relaciona conductor, bus y ruta. |
| `Usuarios` | `Usuarios` | Solo cuentas de administrador y conductor. El pasajero es anónimo y no tiene documento. Ninguna contraseña se guarda en Firestore (RNF-SEG-02). |
| `Ubicaciones_Activas` | `ubicaciones_activas/{busId}` | Mismo propósito; difiere solo la escritura del nombre. Un documento por bus en recorrido, se borra al finalizarlo. |
| `Historial_Recorridos` / `Puntos_GPS` | `Historial_Recorridos/{recorridoId}/Puntos_GPS/{nnnn}` | Coincide. Los puntos se agrupan en lotes de hasta 60 por documento para controlar el número de escrituras. |
| `Logs_Auditoria` | `Notificaciones` | Registro de los cambios realizados por el administrador (creación, edición y eliminación). |
| `Configuracion_Sistema` | — (no implementada) | Los parámetros de operación están definidos en el código (ver abajo). |

## Colecciones adicionales (no previstas en el modelo)

| Colección | Propósito |
|---|---|
| `ETA_Vehiculos/{busId}` | ETA calculado por la Cloud Function `calcularETA`. Se guarda aparte de `ubicaciones_activas` para no disparar la función en bucle (decisión 7). Lectura pública; solo la escribe la función. |
| `Barrios` | Barrios del municipio, usados por el panel para organizar las paradas. |
| `_internal` | Marcadores técnicos de las Cloud Functions (bloqueos y migraciones). Sin acceso desde los clientes. |

## Parámetros de operación (equivalentes a `Configuracion_Sistema`)

| Parámetro | Valor | Ubicación en el código |
|---|---|---|
| Intervalo de muestreo en movimiento | 5 s | `apps/driver-mobile/.../service/SamplingPolicy.kt` |
| Intervalo de muestreo detenido | 30 s | `SamplingPolicy.kt` |
| Criterio de "detenido" | velocidad < 1 m/s y desplazamiento < 10 m | `SamplingPolicy.kt` |
| Puntos por lote del historial | 60 | `apps/driver-mobile/.../service/TripHistoryBuffer.kt` |
| Velocidad urbana de referencia (ETA) | 5 m/s (18 km/h) | `functions/src/eta.ts` |
| Peso de la velocidad reportada (ETA) | 0,3 (si supera 2 m/s) | `functions/src/eta.ts` |
| Tiempo de permanencia por parada (ETA) | 30 s | `functions/src/eta.ts` |
| Caché de rutas y paradas en la función | 5 min | `functions/src/index.ts` |
| Antigüedad máxima de una ubicación en el mapa del pasajero | 120 s | `apps/user-web/src/app/app.ts` |

Si en una iteración posterior se requiere ajustar estos valores sin publicar una nueva versión,
se puede crear `Configuracion_Sistema` y leerla desde la app, la función y la web.
