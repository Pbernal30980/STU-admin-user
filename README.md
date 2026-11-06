# STU - Sistema de Transporte Urbano

## Visión general
STU es un monorepo orientado a construir un ecosistema de movilidad urbana con tres superficies de producto alineadas alrededor de una misma fuente de datos y reglas de negocio:

- admin-web: panel administrativo para gestionar rutas, paradas, barrios, usuarios, buses y asignaciones.
- user-web: portal público para consultar rutas, visualizar trayectorias en mapa y estimar tiempos de llegada.
- driver-mobile: aplicación Android para conductores, pensada para registrar ubicaciones en tiempo real y acompañar la operación del sistema.

El objetivo del proyecto es mejorar la operación del transporte público mediante información en tiempo real, trazabilidad operativa y una experiencia más clara tanto para administradores como para usuarios finales.

## Estado del proyecto
El repositorio se encuentra en una fase funcional estable y en consolidación de calidad. Se prioriza la robustez, la prevención de regresiones y la documentación técnica como parte del ciclo de evolución del producto.

## Arquitectura del repositorio
El proyecto está organizado como un monorepo con Nx y separa claramente los distintos productos y bibliotecas compartidas:

```text
STU-admin-user/
  apps/
    admin-web/          # panel administrativo
    admin-web-e2e/      # pruebas E2E de administración
    user-web/           # frontend para usuarios
    user-web-e2e/       # pruebas E2E del portal público
    driver-mobile/      # app Android para conductores
  libs/
    core-api/           # integración y contratos de API
    core-models/        # modelos compartidos
    feature-maps/       # lógica geoespacial reutilizable
    feature-realtime/   # lógica de eventos en tiempo real
    shared-ui/          # componentes UI compartidos
  functions/            # funciones backend o utilidades serverless
```

## Stack tecnológico
### Frontend web
- Angular 19 con componentes standalone.
- TypeScript como lenguaje principal.
- SCSS/Tailwind para estilos.
- RxJS y signals para estado reactivo.
- Firebase Angular SDK para integrar autenticación y Firestore.

### Aplicación móvil
- Kotlin para la capa de negocio y presentación.
- Gradle con Kotlin DSL.
- Hilt para inyección de dependencias.
- Room para persistencia local.
- MapLibre para visualización geoespacial.
- Firebase Auth y Firestore para sincronización con el backend.
- WorkManager y servicios en primer plano para tracking de ubicación.

### Infraestructura y servicios
- Firebase Authentication.
- Firestore como base de datos en tiempo real.
- Firebase Emulator Suite para desarrollo local.
- Nx como orquestador del monorepo.
- Jest para pruebas unitarias en web.
- Jacoco para cobertura en Android.

## Funcionalidades principales
### admin-web
- Gestión de rutas, paradas, barrios, usuarios y buses.
- Envío desde la lista de usuarios de enlaces oficiales para que los conductores restablezcan su contraseña.
- Eliminación de cuentas de administrador pendiente de habilitar un backend con protecciones seguras.
- Creación y edición de rutas con validación de selección de paradas y barrios.
- Generación de recorridos mediante integración con OSRM.
- Panel operativo con navegación por secciones y flujos guiados.
- Pruebas unitarias sobre servicios, páginas y componentes clave.

### user-web
- Consulta de rutas en tiempo real desde Firestore.
- Centrado inicial del mapa en la ubicación del visitante cuando concede permiso de geolocalización.
- Visualización geoespacial usando Leaflet.
- Búsqueda por nombre de ruta o parada asociada.
- Estimación de tiempos de llegada a partir de ubicaciones activas de buses.
- Panel interactivo orientado a consulta rápida y experiencia móvil.

### driver-mobile
- Inicio y fin de tracking de ubicación.
- Integración con rutas asignadas al conductor.
- Visualización del recorrido en mapa.
- Envío de ubicaciones a Firestore para alimentar la vista pública.
- Arquitectura limpia con separación en data, domain y presentation.

## Modelo de datos y flujo de negocio
El sistema utiliza colecciones y entidades principales para conectar los productos:

- Rutas: información general, paradas ordenadas, puntos del recorrido y estado operativo.
- Paradas: ubicación, nombre y descripción.
- Buses: placa, estado y asignación a ruta.
- ubicacion_es_activas: ubicaciones en vivo de buses para estimar ETA y mostrar movilidad.
- Asignaciones de conductor: vinculación entre conductor, bus y ruta.

Este diseño permite que la información se actualice de manera centralizada y se represente consistentemente en todos los clientes.

## Estrategia de calidad y TDD
El proyecto sigue una estrategia pragmática de desarrollo guiada por pruebas y prevención de regresiones.

### Principios aplicados
- Desarrollo guiado por pruebas para cambios críticos y fixes de regresión.
- Revisión de comportamiento real antes de cerrar cambios funcionales.
- Cobertura mínima como referencia de calidad en las aplicaciones afectadas.
- Validación continua de servicios, páginas y flujos de negocio.

### Cobertura y calidad
- admin-web: cobertura respaldada con Jest y pruebas sobre servicios y vistas.
- user-web: pruebas orientadas a validar interacción, búsqueda y lógica de mapa.
- driver-mobile: cobertura con Jacoco y pruebas unitarias de casos de uso y repositorios.

### Umbrales de referencia
- admin-web: branches 20, functions 22, lines 30, statements 30.
- user-web: branches 25, functions 40, lines 40, statements 40.
- driver-mobile: ratios mínimas de línea, instrucción y clase establecidas en Gradle.

## Requisitos de desarrollo
### Requisitos previos
- Node.js y npm.
- Java 17 para la app Android.
- Android SDK o Android Studio.
- Gradle instalado localmente o accesible desde el entorno.
- Firebase CLI opcional para emuladores.

## Comandos de uso rápido
### Instalar dependencias
```bash
npm install
```

### Ejecutar todas las apps web
```bash
npm run start:all
```

### Ejecutar pruebas generales del monorepo
```bash
npm run test
```

### Levantar admin-web
```bash
npx nx serve admin-web
```

### Levantar user-web
```bash
npx nx serve user-web
```

### Ejecutar pruebas de admin-web con cobertura
```bash
npx nx test admin-web --coverage
```

### Ejecutar pruebas de user-web con cobertura
```bash
npx nx test user-web --coverage
```

### Validar pruebas y cobertura de driver-mobile
```powershell
cd apps/driver-mobile
& 'C:\Gradle\gradle-9.6.1\bin\gradle.bat' app:testDebugUnitTest app:jacocoDebugUnitTestCoverageVerification
```

## Operación local
### Puertos por defecto
- admin-web: 4200.
- user-web: 4201.

### Emuladores Firebase
El proyecto incluye scripts y configuraciones para trabajar con Firebase Emulator Suite en el módulo mobile, útiles para validar reglas, autenticación y Firestore sin depender del entorno remoto.

### Administración de cuentas
El panel no ofrece por ahora acciones para cambiar o restablecer las contraseñas de conductores. La eliminación segura de administradores y la actualización directa de contraseñas requieren Cloud Functions; actualmente esa eliminación queda deshabilitada en la interfaz hasta que el proyecto pueda desplegarlas.

Cuando esté disponible la facturación de Firebase, despliega las funciones y reglas en el mismo proyecto que utiliza admin-web:

```bash
npx -y firebase-tools@latest deploy --project <PROJECT_ID> --only functions,firestore:rules
```

La función valida la sesión y el rol administrativo antes de actuar. Al habilitarla, no permitirá eliminar la cuenta propia, la cuenta protegida ni al último administrador. En la primera operación de administración también elimina los campos heredados de contraseñas en texto plano de los documentos de `Usuarios`; las nuevas cuentas ya no guardan esos campos. El despliegue de Cloud Functions requiere que el proyecto Firebase tenga habilitado el plan de facturación correspondiente.

## Buenas prácticas recomendadas para contribuir
- Mantener cambios enfocados y descritos con claridad.
- Priorizar pruebas antes de cerrar cambios de lógica compleja.
- Documentar decisiones técnicas relevantes en el código o en la documentación del módulo.
- Revisar impacto en los flujos de rutas, paradas, autenticación y mapping antes de publicar cambios.
- Mantener coherencia entre modelos, servicios, vistas y pruebas.

## Roadmap sugerido
- Incrementar gradualmente los umbrales de cobertura por aplicación.
- Unificar la estrategia de quality gates entre web y mobile.
- Fortalecer la trazabilidad de cambios con evidencia de pruebas en cada pull request.
- Expandir la documentación de módulos críticos y reglas de negocio.

## Preparación para producción
### Consideraciones de despliegue
- Las apps web están preparadas para separar configuración por entorno mediante archivos de ambiente explícitos.
- Los entornos de desarrollo, staging y producción deben completarse con valores reales de Firebase y endpoints antes del despliegue.
- Las reglas de Firestore fueron endurecidas para reducir accesos excesivamente amplios y aproximar un modelo más seguro para producción.

### Recomendaciones operativas
- Mantener un proyecto Firebase separado por ambiente y evitar mezclar datos de desarrollo con producción.
- Definir un flujo de despliegue claro para admin-web, user-web y driver-mobile con validación previa en staging.
- Revisar periódicamente los índices de Firestore y las consultas más frecuentes para evitar cuellos de botella operativos.
- Considerar la migración de lógica sensible a Cloud Functions cuando el volumen de negocio crezca.

## Audiencia objetivo
Este repositorio está dirigido a:
- equipos de desarrollo que extienden el ecosistema STU;
- QA e ingeniería de calidad que validan regresiones;
- stakeholders técnicos que necesitan comprender el estado real del sistema.
