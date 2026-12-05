# STU - Sistema de Transporte Urbano

## Visión general
STU es un monorepo que implementa un prototipo de geolocalización de transporte público para municipios pequeños (caso de estudio: Calima El Darién). Tiene cuatro superficies de producto que comparten una misma base de datos y reglas de negocio:

- **landing-page**: página de entrada que dirige al portal del pasajero o al panel administrativo.
- **user-web**: portal público del pasajero (sin inicio de sesión) para consultar rutas, ver los buses en el mapa en tiempo real y su tiempo estimado de llegada (ETA).
- **admin-web**: panel administrativo para gestionar rutas, paradas, barrios, usuarios, buses y asignaciones.
- **driver-mobile**: aplicación Android para conductores que captura y transmite la ubicación del bus en segundo plano.

## Enlaces publicados
Las tres webs se publican en Firebase Hosting bajo un solo enlace:

| Dirección | Contenido |
|---|---|
| https://stu-calima.web.app/ | Landing page (enlace para compartir) |
| https://stu-calima.web.app/app/ | Portal del pasajero (user-web) |
| https://stu-calima.web.app/admin/ | Panel administrativo (admin-web) |

`https://stu-calima-admin.web.app` redirige a `/admin/`. No hace falta tener nada corriendo en un computador para usar estas páginas.

## Arquitectura del repositorio
```text
STU-admin-user/
  apps/
    landing-page/       # página de entrada (/)
    user-web/           # portal del pasajero (/app/)
    admin-web/          # panel administrativo (/admin/)
    *-e2e/              # pruebas E2E (Playwright)
    driver-mobile/      # app Android del conductor
  functions/            # Cloud Functions (ETA y gestión de cuentas)
  docs/                 # documentación técnica (modelo de datos, despliegue)
  scripts/              # build y despliegue de Hosting
  firestore.rules       # reglas de seguridad (única fuente; también las usa el emulador)
  firebase.json         # Hosting, Firestore y Functions
```

## Stack tecnológico
- **Web**: Angular 19 (componentes standalone, signals), TypeScript, SCSS/Tailwind, Leaflet + OpenStreetMap.
- **Móvil**: Kotlin, Android 8.0+ (minSdk 26), Hilt, Room, MapLibre, Fused Location Provider y un Foreground Service de tipo `location`.
- **Backend**: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting).
- **Herramientas**: Nx, Jest, Playwright, JaCoCo, Firebase Emulator Suite.

## Funcionalidades principales
### driver-mobile
- Inicio de sesión solo para cuentas con rol de conductor; "Iniciar recorrido" solo con bus asignado.
- Captura en segundo plano: cada 5 s en movimiento y como máximo cada 30 s detenido (`SamplingPolicy`).
- Envío de la ubicación a `ubicaciones_activas/{busId}` con la marca temporal del dispositivo; funciona sin conexión (caché offline de Firestore).
- Historial del recorrido en lotes de 60 puntos (`Historial_Recorridos/{id}/Puntos_GPS`).
- Prueba de concepto NMEA 0183: en builds de depuración guarda las tramas crudas en `files/nmea/*.log`.

### user-web
- Rutas, paradas y buses en tiempo real con listeners de Firestore (sin polling).
- ETA a la siguiente parada: lo lee de `ETA_Vehiculos` (Cloud Function) y, si no existe, lo calcula en el navegador con el mismo algoritmo (`apps/user-web/src/app/bus-eta.ts`).
- Búsqueda por ruta o parada y centrado en la ubicación del visitante.

### admin-web
- Solo admite cuentas con rol de administrador (login y guard de rutas).
- Gestión de rutas, paradas, barrios, usuarios, buses y asignaciones de conductor.
- Generación de recorridos con OSRM.

## Modelo de datos
La relación entre el modelo de datos del anteproyecto y las colecciones implementadas está en [docs/modelo-de-datos.md](docs/modelo-de-datos.md). Colecciones principales: `Rutas`, `Paradas`, `Buses`, `Usuarios`, `Asignaciones`, `ubicaciones_activas`, `Historial_Recorridos`, `ETA_Vehiculos` y `Notificaciones`.

## Requisitos de desarrollo
- Node.js (LTS) y npm.
- Java 17 y Android SDK (Android Studio) para la app móvil.
- Firebase CLI (se usa con `npx -y firebase-tools@latest`, no requiere instalación global).

## Desarrollo local
### Instalar dependencias
```bash
npm install
```

### Levantar las tres webs con un solo comando
```bash
npm run start:all
```

| Web | Dirección local |
|---|---|
| landing-page | http://localhost:4200 |
| user-web | http://localhost:4201 |
| admin-web | http://localhost:4202 |

- La salida de las tres apps se muestra junta en la consola, con el nombre de cada proyecto como prefijo.
- Se detienen todas con `Ctrl + C`.
- Si aparece un error de puerto en uso, ya hay otra instancia corriendo (por ejemplo, un `nx serve` abierto en otra terminal): ciérrala antes de ejecutar `start:all`.
- En local, los botones de la landing llevan a `localhost:4201` y `localhost:4202`. En producción llevan a `/app/` y `/admin/`.

### Levantar una sola web
```bash
npx nx serve landing-page
```
```bash
npx nx serve user-web
```
```bash
npx nx serve admin-web
```

### Pruebas
```bash
npm run test
```
Ejecuta las pruebas de todos los proyectos uno a la vez (en Windows, correrlas en paralelo junto con los servidores de desarrollo puede provocar fallas por falta de recursos).

```bash
npx nx test admin-web --coverage
```
```bash
cd functions && npm test
```
```bash
npm run test:emulators
```
Levanta los emuladores de Firestore y Auth, ejecuta las pruebas de `firestore.rules` (`tests/firestore-rules/`) y las de integración de las Cloud Functions (`functions/src/index.test.ts`), y los apaga al terminar. Requiere Java. También se pueden correr por separado con `npm run test:rules` y `npm run test:functions:emulator`.
```powershell
cd apps/driver-mobile
& 'C:\Gradle\gradle-9.6.1\bin\gradle.bat' app:testDebugUnitTest app:jacocoDebugUnitTestCoverageVerification
```

### Emuladores de Firebase
`apps/driver-mobile/emulators/` incluye scripts y datos semilla. El emulador usa el mismo `firestore.rules` de la raíz.

## Publicación (Firebase Hosting, plan gratuito)
```bash
npm run deploy:hosting
```
1. `npm run build:prod` ejecuta `scripts/build-hosting.js`, que compila las tres webs en modo producción y las reúne en `dist/hosting` (landing en `/`, user-web en `/app/`, admin-web en `/admin/`).
2. Luego despliega en el sitio `stu-calima` y deja `stu-calima-admin` como redirección.

Las páginas HTML se sirven sin caché (cada visita recibe la última versión) y los archivos JS/CSS con hash se guardan en caché un año.

Para desplegar solo las reglas de Firestore:
```bash
npx -y firebase-tools@latest deploy --only firestore:rules
```

## Pendiente: activar Cloud Functions (requiere plan Blaze)
Sin Blaze el sistema funciona: ubicación en vivo, historial, ETA (calculado en el navegador), roles y reglas. Cuando se active el plan Blaze:

1. Configurar una **alerta de presupuesto** (por ejemplo US$1) en Google Cloud → Facturación → Presupuestos y alertas.
2. Desplegar funciones y reglas:
   ```bash
   npx -y firebase-tools@latest deploy --only functions,firestore:rules
   ```
   - `calcularETA`: calcula el ETA en el backend y lo escribe en `ETA_Vehiculos/{bus}`. La web lo usa automáticamente.
   - `createUserAccount` y `manageUserAccount`: crear cuentas con rol, cambiar contraseñas de conductores y eliminar usuarios.
3. Asignar los roles (custom claims) a las cuentas existentes. No requiere Blaze y puede hacerse antes:
   ```bash
   cd functions
   node scripts/sync-role-claims.js --project stu-calima
   node scripts/sync-role-claims.js --project stu-calima --apply
   ```
   El primero solo simula; el segundo aplica. Requiere `gcloud auth application-default login`. Luego cada usuario debe cerrar e iniciar sesión.
4. Poner `serverAccountManagement: true` en `apps/admin-web/src/environments/environment*.ts` y volver a publicar con `npm run deploy:hosting`.
5. Cuando todas las cuentas tengan claim, quitar en `firestore.rules`, `FirestoreAuthDataSource.kt`, `gtu-auth.service.ts` y `functions/src/index.ts` la alternativa de transición que lee el rol desde `Usuarios.Rol`.

## Estrategia de calidad
- Pruebas unitarias en web (Jest), funciones (`node:test`) y Android (JUnit + JaCoCo).
- Las reglas de Firestore y las Cloud Functions se validan contra Firebase Emulator Suite antes de desplegarse.
- Umbrales de cobertura de referencia: admin-web (branches 20, lines 30), user-web (branches 25, lines 40), driver-mobile (ratios mínimas definidas en Gradle).
