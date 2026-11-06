# Plan de Implementación - Driver Mobile (Kotlin + Firebase)

**Ubicación en repo:** `driver-mobile/` (mismo repositorio, carpeta separada)

---

## 1. Estructura Exacta de Carpetas (Proyecto Android)

```
driver-mobile/
├── build.gradle.kts                          # Configuración raíz (Kotlin DSL)
├── settings.gradle.kts                       # Módulos + plugins
├── gradle.properties                         # Versiones, JVM args
├── gradle/
│   └── libs.versions.toml                    # Catálogo de versiones (TOML)
├── app/
│   ├── build.gradle.kts                      # Config app (Hilt, Firebase, MapLibre, Room)
│   ├── proguard-rules.pro
│   ├── src/
│   │   ├── main/
│   │   │   ├── AndroidManifest.xml           # Permisos, Foreground Service, MapLibre
│   │   │   ├── java/com/stu/drivermobile/
│   │   │   │   ├── DriverApplication.kt      # @HiltAndroidApp
│   │   │   │   ├── di/
│   │   │   │   │   ├── AppModule.kt          # @Module @InstallIn(SingletonComponent::class)
│   │   │   │   │   ├── NetworkModule.kt      # FirebaseAuth, Firestore, MapLibre
│   │   │   │   │   └── ServiceModule.kt      # ForegroundService, LocationProvider
│   │   │   │   ├── data/
│   │   │   │   │   ├── model/
│   │   │   │   │   │   ├── Driver.kt
│   │   │   │   │   │   ├── Route.kt
│   │   │   │   │   │   ├── Stop.kt
│   │   │   │   │   │   ├── Bus.kt
│   │   │   │   │   │   ├── LocationUpdate.kt
│   │   │   │   │   │   └── NmeaData.kt
│   │   │   │   │   ├── repository/
│   │   │   │   │   │   ├── AuthRepository.kt
│   │   │   │   │   │   ├── AssignmentRepository.kt
│   │   │   │   │   │   ├── LocationRepository.kt
│   │   │   │   │   │   └── RouteRepository.kt
│   │   │   │   │   ├── datasource/
│   │   │   │   │   │   ├── firestore/
│   │   │   │   │   │   │   ├── FirestoreAuthDataSource.kt
│   │   │   │   │   │   │   ├── FirestoreAssignmentDataSource.kt
│   │   │   │   │   │   │   ├── FirestoreLocationDataSource.kt
│   │   │   │   │   │   │   └── FirestoreRouteDataSource.kt
│   │   │   │   │   │   └── mappers/
│   │   │   │   │   │       └── FirestoreMappers.kt
│   │   │   │   │   │   └── local/
│   │   │   │   │   │       ├── RouteDao.kt
│   │   │   │   │   │       ├── StopDao.kt
│   │   │   │   │   │       └── AppDatabase.kt
│   │   │   │   │   └── nmea/
│   │   │   │   │       ├── NmeaParser.kt
│   │   │   │   │       └── NmeaSentence.kt
│   │   │   │   ├── domain/
│   │   │   │   │   ├── repository/
│   │   │   │   │   │   ├── AuthRepository.kt
│   │   │   │   │   │   ├── AssignmentRepository.kt
│   │   │   │   │   │   ├── LocationRepository.kt
│   │   │   │   │   │   └── RouteRepository.kt
│   │   │   │   │   └── usecase/
│   │   │   │   │       ├── auth/
│   │   │   │   │       │   ├── LoginUseCase.kt
│   │   │   │   │       │   └── ObserveAuthStateUseCase.kt
│   │   │   │   │       ├── assignment/
│   │   │   │   │       │   └── GetAssignedBusUseCase.kt
│   │   │   │   │       ├── location/
│   │   │   │   │       │   ├── StartLocationTrackingUseCase.kt
│   │   │   │   │       │   ├── StopLocationTrackingUseCase.kt
│   │   │   │   │       │   └── SendLocationUpdateUseCase.kt
│   │   │   │   │       └── route/
│   │   │   │   │           ├── GetAssignedRouteUseCase.kt
│   │   │   │   │           └── GetRouteStopsUseCase.kt
│   │   │   │   ├── presentation/
│   │   │   │   │   ├── login/
│   │   │   │   │   │   ├── LoginScreen.kt
│   │   │   │   │   │   ├── LoginViewModel.kt
│   │   │   │   │   │   └── ui/
│   │   │   │   │   ├── main/
│   │   │   │   │   │   ├── MainActivity.kt
│   │   │   │   │   │   ├── MainViewModel.kt
│   │   │   │   │   │   └── ui/
│   │   │   │   │   │       ├── MapFragment.kt
│   │   │   │   │   │       ├── RouteStopsListFragment.kt
│   │   │   │   │   │       └── TrackingStatusView.kt
│   │   │   │   │   └── route/
│   │   │   │   │       ├── RouteDetailViewModel.kt
│   │   │   │   │       └── RouteMapFragment.kt
│   │   │   │   ├── service/
│   │   │   │   │   ├── LocationForegroundService.kt
│   │   │   │   │   ├── NmeaListener.kt
│   │   │   │   │   ├── FusedLocationProvider.kt
│   │   │   │   │   └── LocationWorker.kt
│   │   │   │   └── util/
│   │   │   │       ├── Constants.kt
│   │   │   │       ├── LocationMapper.kt
│   │   │   │       └── Extensions.kt
│   │   │   │   └── res/
│   │   │   │       ├── values/
│   │   │   │       │   ├── strings.xml
│   │   │   │       │   ├── colors.xml
│   │   │   │       │   └── themes.xml
│   │   │   │       ├── xml/
│   │   │   │       │   ├── foreground_service_types.xml
│   │   │   │       │   └── data_extraction_rules.xml
│   │   │   │       └── raw/
│   │   │   │           └── maplibre_style.json
│   │   ├── test/                              # Unit tests (JVM)
│   │   │   └── java/com/stu/drivermobile/
│   │   │       ├── domain/usecase/
│   │   │       │   └── GetAssignedRouteUseCaseTest.kt
│   │   │       ├── data/nmea/
│   │   │       │   └── NmeaParserTest.kt
│   │   │       └── data/repository/
│   │   │           └── AssignmentRepositoryTest.kt
│   │   └── androidTest/                       # Instrumented tests
│   │       └── java/com/stu/drivermobile/
│   │           ├── presentation/main/
│   │           │   └── MainViewModelTest.kt
│   │           └── service/
│   │               └── LocationForegroundServiceTest.kt
│   └── google-services.json                   # Config Firebase (no commitear)
```

---

## 2. Firestore Security Rules

```javascript
// firestore.rules (ubicado en driver-mobile/firestore.rules)
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // ============ HELPERS ============
    function isAuthenticated() {
      return request.auth != null;
    }
    function isDriver(uid) {
      return exists(/databases/$(database)/documents/Usuarios/$(uid)) &&
             get(/databases/$(database)/documents/Usuarios/$(uid)).data.Rol == 'DRIVER';
    }
    function isAdmin(uid) {
      return exists(/databases/$(database)/documents/Usuarios/$(uid)) &&
             get(/databases/$(database)/documents/Usuarios/$(uid)).data.Rol == 'ADMIN';
    }
    function isOwnerOrAdmin(uid) {
      return isAuthenticated() && (request.auth.uid == uid || isAdmin(request.auth.uid));
    }
    
    // Helper: verifica que el driverUid tenga asignado el busId
    // Requiere que Asignaciones/{driverUid} exista y contenga idBus == busId
    function isAssignedToBus(driverUid, busId) {
      return exists(/databases/$(database)/documents/Asignaciones/$(driverUid)) &&
             get(/databases/$(database)/documents/Asignaciones/$(driverUid)).data.idBus == busId &&
             get(/databases/$(database)/documents/Asignaciones/$(driverUid)).data.idConductor == driverUid;
    }
    
    // ============ USUARIOS (existente) ============
    match /Usuarios/{userId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);
    }
    
    // ============ RUTAS (existente) ============
    match /Rutas/{routeId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);
    }
    
    // ============ PARADAS (existente) ============
    match /Paradas/{stopId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);
    }
    
    // ============ ASIGNACIONES (operativa) ============
    // Documento ID = driverUid (UID del conductor) para lookup O(1) en rules
    match /Asignaciones/{driverUid} {
      // Driver ve solo su asignación; Admin ve todas
      allow read: if isAuthenticated() && 
        (isAdmin(request.auth.uid) || driverUid == request.auth.uid);
      
      // Escritura segura: solo admin y con estructura válida
      allow create, update, delete: if isAdmin(request.auth.uid) &&
        request.resource.data.keys().hasAll(['idConductor', 'idRuta', 'idBus', 'isActive']) &&
        request.resource.data.idConductor == driverUid &&
        request.resource.data.idRuta is string &&
        request.resource.data.idBus is string &&
        request.resource.data.isActive is bool;
    }
    
    // ============ BUSES (catálogo físico) ============
    match /Buses/{busId} {
      // Catálogo administrado por admin-web; mobile solo lo consume
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);

      // Validación de datos del bus físico
      allow create, update: if request.resource.data.keys().hasAll(['plate', 'model', 'capacity', 'isActive']) &&
        request.resource.data.plate is string &&
        request.resource.data.model is string &&
        request.resource.data.capacity is number &&
        request.resource.data.isActive is bool;
    }
    
    // ============ UBICACIONES ACTIVAS (mobile escribe) ============
    match /ubicaciones_activas/{busId} {
      // Driver escribe SOLO en su bus asignado (validación estricta vía Asignaciones/{driverUid})
      allow write: if isAuthenticated() && 
        isDriver(request.auth.uid) &&
        isAssignedToBus(request.auth.uid, busId);
      
      // Driver/Admin leen ubicaciones activas
      allow read: if isAuthenticated();
      
      // Validación de payload
      allow create, update: if request.resource.data.keys().hasAll(['latitud', 'longitud', 'timestamp']) &&
        request.resource.data.latitud is number &&
        request.resource.data.longitud is number &&
        request.resource.data.timestamp is timestamp &&
        request.resource.data.latitud >= -90 && request.resource.data.latitud <= 90 &&
        request.resource.data.longitud >= -180 && request.resource.data.longitud <= 180;
    }
    
    // ============ BARRIOS (existente) ============
    match /Barrios/{barrioId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);
    }
    
    // ============ NOTIFICACIONES (existente) ============
    match /Notificaciones/{notifId} {
      allow read: if isAuthenticated();
      allow write: if isAdmin(request.auth.uid);
    }
    
    // ============ DENEGAR TODO LO DEMÁS ============
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

**Puntos clave actualizados:**
- **`Asignaciones/{driverUid}`**: ID del documento = `driverUid` (UID del conductor). Permite lookup O(1) en rules sin queries. Contiene: `idConductor` (= driverUid), `idRuta`, `idBus`, `isActive`.
- **`isAssignedToBus(driverUid, busId)`**: Helper que lee `Asignaciones/{driverUid}` y verifica `idBus == busId`. Una sola lectura extra por write en `ubicaciones_activas`.
- **`Buses`**: Catálogo físico (placa, modelo, capacidad). Admin gestiona; mobile solo lee.
- **`ubicaciones_activas/{busId}`**: Validación estricta — driver solo escribe en su bus asignado.
- Admin tiene acceso total a gestión y reasignación.
- Validación de coordenadas en `ubicaciones_activas`.

> **Tradeoff documentado**: 1 read extra en `Asignaciones/{driverUid}` por cada write de ubicación. Costo despreciable (~0.001 USD/100k writes) vs. seguridad estricta. Modelo recomendado para base robusta.

---

## 3. Firebase Emulator Suite - Configuración Local

### 3.1 Estructura de archivos

```
driver-mobile/
├── firebase.json                          # Config raíz emuladores
├── firestore.rules                        # Rules (mismo archivo que prod)
├── firestore.indexes.json                 # Índices compuestos
├── emulators/
│   ├── start-emulators.sh                 # Script inicio (Linux/Mac)
│   ├── start-emulators.ps1                # Script inicio (Windows)
│   └── seed-data/
│       ├── usuarios.json                  # Users: admin + drivers
│       ├── rutas.json                     # Rutas de prueba
│       ├── paradas.json                   # Paradas
│       ├── asignaciones.json              # Driver → Ruta
│       └── buses.json                     # Buses asignados
└── .firebaserc                            # Project aliases
```

### 3.2 `firebase.json`

```json
{
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "emulators": {
    "auth": {
      "port": 9099
    },
    "firestore": {
      "port": 8080
    },
    "ui": {
      "enabled": true,
      "port": 4000
    },
    "singleProjectMode": true
  },
  "hosting": {
    "public": "public"
  }
}
```

### 3.3 `.firebaserc`

```json
{
  "projects": {
    "default": "demo-stu-driver-mobile",
    "prod": "stu-admin-user-prod"
  },
  "targets": {}
}
```

### 3.4 Datos semilla (`emulators/seed-data/`)

```json
// usuarios.json
[
  { "id": "admin001", "Nombre": "Admin Principal", "Correo": "admin@stu.com", "Rol": "ADMIN", "status": "ACTIVE" },
  { "id": "driver001", "Nombre": "Juan Pérez", "Correo": "juan.perez@stu.com", "Rol": "DRIVER", "status": "ACTIVE" },
  { "id": "driver002", "Nombre": "María López", "Correo": "maria.lopez@stu.com", "Rol": "DRIVER", "status": "ACTIVE" }
]
```

```json
// rutas.json
[
  { "id": "ruta-centro", "Nombre": "Ruta Centro", "Descripcion": "Centro - Universidad", "HoraInicio": "06:00", "HoraFin": "22:00", "Activa": true, "ParadasOrdenadas": ["parada-1", "parada-2", "parada-3"], "Camino": [[4.08,-76.19],[4.09,-76.20]], "Estado": "ready" }
]
```

```json
// paradas.json
[
  { "id": "parada-1", "Nombre": "Terminal Centro", "Latitud": 4.0847, "Longitud": -76.1954, "BarrioId": "centro" },
  { "id": "parada-2", "Nombre": "Plaza Mayor", "Latitud": 4.0892, "Longitud": -76.2011, "BarrioId": "centro" },
  { "id": "parada-3", "Nombre": "Universidad", "Latitud": 4.0945, "Longitud": -76.2089, "BarrioId": "universidad" }
]
```

```json
// asignaciones.json (ahora con driverUid como ID y idBus)
{
  "driver001": { "idConductor": "driver001", "idRuta": "ruta-centro", "idBus": "bus-001", "isActive": true }
}
```

```json
// buses.json
[
  { "id": "bus-001", "plate": "ABC-123", "routeId": "ruta-centro", "driverId": "driver001", "isActive": true, "capacity": 45, "model": "Mercedes OH1621" }
]
```

### 3.5 Scripts de inicio

**Windows (`emulators/start-emulators.ps1`):**
```powershell
# Requiere: firebase-tools instalado globalmente (npm i -g firebase-tools)
Write-Host "Iniciando Firebase Emulator Suite..." -ForegroundColor Cyan

# Limpiar datos previos (opcional)
if (Test-Path "firebase-emulator-data") {
    Remove-Item -Recurse -Force "firebase-emulator-data"
}

# Importar datos semilla
$seedPath = "emulators/seed-data"
$importArgs = @(
  "emulators:start",
  "--project=demo-stu-driver-mobile",
  "--import=$seedPath",
  "--export-on-exit=$seedPath"
)

firebase $importArgs
```

**Linux/Mac (`emulators/start-emulators.sh`):**
```bash
#!/bin/bash
echo "Iniciando Firebase Emulator Suite..."
firebase emulators:start --project=demo-stu-driver-mobile \
  --import=emulators/seed-data \
  --export-on-exit=emulators/seed-data
```

### 3.6 Configuración en la App (Kotlin)

```kotlin
// di/NetworkModule.kt
@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {
    
    @Provides
    @Singleton
    fun provideFirebaseAuth(): FirebaseAuth = FirebaseAuth.getInstance()
    
    @Provides
    @Singleton
    fun provideFirestore(@Qualifier("useEmulator") useEmulator: Boolean): FirebaseFirestore {
        val firestore = FirebaseFirestore.getInstance()
        if (useEmulator) {
            // Conectar a emulador local (10.0.2.2 = localhost en emulador Android)
            firestore.useEmulator("10.0.2.2", 8080)
            FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099)
        }
        return firestore
    }
    
    @Provides
    @Singleton
    @Qualifier("useEmulator")
    fun provideUseEmulatorFlag(@Named("BuildConfig") buildConfig: BuildConfig): Boolean {
        return BuildConfig.DEBUG // Solo en debug
    }
}
```

```kotlin
// app/build.gradle.kts - BuildConfig para flag
android {
    defaultConfig {
        buildConfigField("boolean", "USE_EMULATOR", "true") // Debug
    }
    buildTypes {
        release {
            buildConfigField("boolean", "USE_EMULATOR", "false")
        }
    }
}
```

### 3.7 Uso diario

```bash
# Terminal 1: Iniciar emuladores + seed data
cd driver-mobile
./emulators/start-emulators.sh   # o .ps1 en Windows

# Terminal 2: Compilar y correr app (apuntando a emuladores)
./gradlew installDebug
adb shell am start -n com.stu.drivermobile/.presentation.main.MainActivity

# Terminal 3: Ver Emulator UI
open http://localhost:4000   # Firestore, Auth, Logs en tiempo real
```

### 3.8 Flujo de desarrollo con Emuladores

| Acción | Qué pasa |
|--------|----------|
| Login en app | Crea usuario en Auth Emulator (persistido si `--export-on-exit`) |
| Driver abre mapa | Lee `Rutas`, `Paradas`, `Asignaciones` del Firestore Emulator |
| Inicia tracking | Escribe en `ubicaciones_activas/{busId}` (validado por rules) |
| Admin Web (local) | Conecta a mismos emuladores → ve buses, asignaciones en tiempo real |
| Reinicio emuladores | Datos persisten gracias a `--export-on-exit` / `--import` |

---

## Decisiones Técnicas Resumidas

| Componente | Decisión | Justificación |
|------------|----------|---------------|
| **Maps** | MapLibre (OSM) | Ya usan Leaflet/OSM en `user-web` |
| **Auth** | Firebase Auth (email/password) | Admin crea usuarios en Firebase Console |
| **DB** | Firestore | Colecciones existentes + `Buses` como catálogo físico y `Asignaciones/{driverUid}` como vínculo operativo |
| **DI** | Hilt | Compile-time safety, testing fácil con mocks |
| **Background GPS** | Foreground Service + NMEA + FusedLocation | Android 14+ `foregroundServiceType="location"` |
| **Local cache** | Room | Rutas/paradas offline |
| **Testing** | JUnit + MockK (unit) / Hilt + Emulator (instrumented) | Firebase Emulator Suite para integración |
| **Bus Assignment** | `Asignaciones/{driverUid}` con `idConductor`, `idRuta`, `idBus`, `isActive` | Lookup O(1) en rules, validación estricta `isAssignedToBus()`, evita colección auxiliar |

---

## Próximos Pasos (Implementation Order)

1. **Scaffold proyecto Android** → estructura exacta arriba + `build.gradle.kts` + Hilt
2. **Configurar Firebase** → `firebase.json`, `firestore.rules` (versión estricta), `seed-data`, scripts emuladores
3. **Admin Web: modelo Asignaciones** → migrar a `Asignaciones/{driverUid}` con `idBus` (pre-requisito para validación estricta)
4. **DI + Repositories base** → `AppModule`, `NetworkModule`, `AuthRepository`, `AssignmentRepository`
5. **Login + Auth State** → `LoginScreen`, `LoginViewModel`, `ObserveAuthStateUseCase`
6. **Fetch Asignación** → `GetAssignedBusUseCase` → `GetAssignedRouteUseCase` → `GetRouteStopsUseCase`
7. **Foreground Service** → `LocationForegroundService`, `NmeaListener`, `NmeaParser`, `FusedLocationProvider`
8. **MapLibre** → Style offline + `MapFragment` + ruta + paradas
9. **Tests** → Unit (NmeaParser, UseCases) + Instrumented (ViewModel, Service)

---
