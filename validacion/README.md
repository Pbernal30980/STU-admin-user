# Datos de la validación

Archivos que respaldan el Capítulo 6 del trabajo de grado *STU – Sistema de Transporte Urbano* (Calima El Darién). El Anexo B del documento describe cada conjunto, su diccionario de datos y cómo se reproducen los resultados.

| Carpeta o archivo | Fecha | Contenido |
|---|---|---|
| `latencia-stu-2026-11-07-18-20.csv` | 2026-11-07 | Registro de latencia de extremo a extremo de la prueba en vehículo (287 muestras), descargado de la web del pasajero con `?latencia=1` |
| `simulacion_2026-11-12/` | 2026-11-12 | Simulación con ubicaciones inyectadas sobre los emuladores de Firebase: scripts de siembra, inyección, registro y análisis, con sus datos y resultados |
| `bateria_2026-11-12/` | 2026-11-12 | Historial de batería del teléfono de prueba (`dumpsys batterystats --history`), filtrado |
| `lighthouse/` | 2026-11-12 | Nueve informes de Lighthouse 12.8.2 de la web del pasajero (tres por perfil) |
| `nmea_2026-11-07/` | 2026-11-07 | Los dos registros NMEA completos de la prueba en vehículo (comprimidos con gzip), un extracto, el script de análisis y sus resultados |
| `carga_2026-12-05/` | 2026-12-05 | Prueba de carga sobre los emuladores de Firestore y Authentication: varios buses escribiendo cada 5 s y pasajeros escuchando, con latencia y entregas por escenario |
| `encuesta_2026-12/` | 2026-12-06 y 2026-12-07 | Respuestas anonimizadas de la encuesta de aceptación para pasajeros (20), con los scripts de anonimización y de análisis (SUS, aceptación y tareas) y sus resultados |

## Notas

- **Historial de batería.** El historial original (43 MB) incluye los eventos de todas las aplicaciones del teléfono personal del autor. Para publicarlo se quitaron los nombres de las demás aplicaciones con `filtrar_historial.py`. Se conservan el nivel y el estado de la batería, la conexión a la corriente, la pantalla, el GPS, la señal y los eventos de la aplicación STU (`com.pedrobernal.stucalima`), que son los que usa la sección 6.4.5.
- **Simulación.** `seed.js` crea una cuenta de prueba solo en el emulador local de Authentication; no corresponde a ninguna cuenta del proyecto publicado.
- **Prueba de carga.** Se ejecuta con `npx -y firebase-tools@latest emulators:exec --only firestore,auth --project demo-stu "node validacion/carga_2026-12-05/carga.js"`. Las cuentas que crea existen solo en el emulador. Los resultados describen el entorno local, no la capacidad del servicio en producción.
- **Encuesta de pasajeros.** El formulario no pedía nombre, correo, teléfono ni ubicación. `anonimizar.py` reemplaza la marca temporal por la fecha y un identificador (P01 a P20); los comentarios se conservan tal como se escribieron. `python analizar.py` reproduce las cifras de la sección 6.6.
- **Horas.** Las marcas de tiempo terminadas en `Z` están en UTC; la hora de Colombia es UTC−5.
