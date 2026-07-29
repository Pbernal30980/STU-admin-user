# STU - Sistema de Transporte Urbano

## 1. Vision General
STU es una plataforma integral para la gestion y consulta del transporte urbano, construida como monorepo para coordinar productos web y mobile sobre una misma base de datos y reglas de negocio.

El objetivo principal es mejorar la operacion del transporte publico y la experiencia de los pasajeros mediante informacion en tiempo real, administracion centralizada y trazabilidad tecnica de cambios.

El ecosistema incluye tres aplicaciones:

1. admin-web: panel administrativo para gestion de rutas, paradas, usuarios y monitoreo operativo.
2. user-web: portal publico para consulta de rutas, visualizacion en mapa y estimaciones de llegada.
3. driver-mobile: app Android para conductores, enfocada en tracking GPS y reporte de ubicaciones.

## 2. Estado Actual Del Proyecto (Julio 2026)
El proyecto se encuentra en una fase funcional estable, con enfoque activo en calidad y prevencion de regresiones.

### 2.1 Capacidades implementadas
1. user-web:
- Busqueda de rutas por nombre o descripcion.
- Busqueda por paradas asociadas.
- Panel inferior con modo de resultados y regreso al estado previo.
- Flujo de visualizacion orientado a consulta rapida en tiempo real.

2. admin-web:
- Cobertura de pruebas en rutas, guardas, servicios, layout y paginas principales.
- Configuracion estabilizada tras correcciones de comportamiento en runtime.

3. driver-mobile:
- Pruebas unitarias en casos de uso de autenticacion, ruta y tracking.
- Pruebas en capa de repositorio para cache local, remoto y escenarios de regresion.
- Integracion de Jacoco para control de cobertura en validaciones de build.

### 2.2 Estado de calidad
Los tres productos mantienen suites de pruebas activas y ejecuciones exitosas en las validaciones recientes.

## 3. Arquitectura Tecnica
### 3.1 Stack principal
1. Monorepo y orquestacion: Nx 22.
2. Frontend web: Angular 19 (standalone components).
3. Backend cloud: Firebase Authentication + Firestore.
4. Visualizacion geoespacial:
- user-web: Leaflet.
- driver-mobile: MapLibre.
5. Mobile Android:
- Kotlin + Gradle.
- Hilt para inyeccion de dependencias.
- Room para persistencia local.

### 3.2 Organizacion del repositorio
```text
STU-admin-user/
  apps/
    admin-web/
    admin-web-e2e/
    user-web/
    user-web-e2e/
    driver-mobile/
  libs/
    core-api/
    core-models/
    feature-maps/
    feature-realtime/
    shared-ui/
  functions/
```

## 4. Estrategia De Calidad Y TDD
El proyecto sigue una estrategia TDD pragmatica orientada a estabilidad funcional y control de regresiones:

1. Red-Green-Refactor en evolutivos y fixes.
2. Pruebas de regresion para bugs reales ya observados.
3. Umbrales de cobertura como gate de calidad por aplicacion.

### 4.1 Umbrales de cobertura vigentes
1. admin-web (Jest global):
- branches: 20
- functions: 22
- lines: 30
- statements: 30

2. user-web (Jest global):
- branches: 25
- functions: 40
- lines: 40
- statements: 40

3. driver-mobile (Jacoco):
- LINE covered ratio minimo: 0.10
- INSTRUCTION covered ratio minimo: 0.10
- CLASS covered ratio minimo: 0.18

### 4.2 Referencia de cobertura reciente
1. user-web: Statements 46.19%, Branches 27.96%, Functions 44.23%, Lines 46.41%.
2. admin-web: cobertura global por encima de umbrales configurados.
3. driver-mobile: testDebugUnitTest y jacocoDebugUnitTestCoverageVerification en verde.

## 5. Ejecucion Y Operacion
### 5.1 Comandos base
1. Instalar dependencias:
```bash
npm install
```

2. Ejecutar comandos Nx:
```bash
npm run nx -- <comando>
```

3. Ejecutar pruebas generales:
```bash
npm run test
```

### 5.2 Desarrollo local web
1. Levantar admin-web:
```bash
npx nx serve admin-web
```

2. Levantar user-web:
```bash
npx nx serve user-web
```

### 5.3 Validacion de calidad por aplicacion
1. admin-web con coverage:
```bash
npx nx test admin-web --coverage
```

2. user-web con coverage:
```bash
npx nx test user-web --coverage
```

3. driver-mobile con tests y gate de cobertura:
```powershell
cd apps/driver-mobile
& 'C:\Gradle\gradle-9.6.1\bin\gradle.bat' app:testDebugUnitTest app:jacocoDebugUnitTestCoverageVerification
```

## 6. Consideraciones Operativas
1. Puertos:
- admin-web usa 4200 por defecto.
- user-web usa 4201 por defecto.
- Si hay conflictos, ajustar puerto al iniciar la app.

2. driver-mobile:
- En este repositorio no se incluye gradlew o gradlew.bat dentro de apps/driver-mobile.
- Se requiere Gradle instalado en el equipo o ejecucion desde Android Studio.

3. Entorno Firebase local:
- Existen utilidades de emuladores en apps/driver-mobile/emulators.

## 7. Riesgos Conocidos Y Mitigacion
1. Riesgo de regresion en logica de busqueda y panel de user-web:
- Mitigado con pruebas de regresion y fortalecimiento de cobertura.

2. Riesgo de warnings de compilacion en mobile:
- Mitigado parcialmente mediante ajustes en KAPT y Room.
- Recomendado monitoreo continuo en upgrades de AGP, Kotlin y Hilt.

## 8. Hoja De Ruta Recomendada
1. Incrementar umbrales de cobertura gradualmente por sprint.
2. Definir un quality gate unificado para CI (web + mobile).
3. Exigir evidencia breve Red-Green-Refactor en PRs para trazabilidad de TDD.

## 9. Audiencia Objetivo De Este Repositorio
Este repositorio esta orientado a:

1. Equipos de desarrollo que extienden funcionalidad del ecosistema STU.
2. QA e ingenieria de calidad que validan regresiones y cobertura.
3. Stakeholders tecnicos que requieren visibilidad del estado real de la plataforma.

Con esta estructura, el proyecto mantiene una base clara para evolucion funcional sin perder control de calidad.
