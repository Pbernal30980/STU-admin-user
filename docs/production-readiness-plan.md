# Plan de preparación para producción y Cloud Functions

## Objetivo
Preparar el proyecto STU para una transición segura hacia producción y dejar una base sólida para futuras migraciones a Cloud Functions de Firebase sin comprometer la estabilidad ni generar costos innecesarios.

## Fase 1 — Seguridad y Firestore
### Prioridad: Alta

### Objetivos
- Reforzar las reglas de Firestore para que reflejen correctamente los roles de administrador, conductor y usuario.
- Reducir el acceso innecesario a colecciones sensibles.
- Definir una estrategia de datos clara para producción.

### Tareas principales
1. Revisar y ajustar [firestore.rules](../firestore.rules).
2. Definir permisos por rol:
   - Admin: acceso completo a gestión operativa.
   - Driver: acceso limitado a su asignación y ubicaciones.
   - Usuario público: lectura limitada a información necesaria para consulta.
3. Añadir validaciones de campos y estructura en la capa de aplicación y en reglas.
4. Crear un plan de colecciones y documentos para producción.

### Entregables
- Reglas de Firestore más seguras y específicas.
- Documentación del modelo de permisos por rol.

## Fase 2 — Entornos y despliegue
### Prioridad: Alta

### Objetivos
- Separar claramente el entorno de desarrollo del entorno de producción.
- Preparar el proyecto para desplegar apps web distintas y de forma controlada.

### Tareas principales
1. Crear una estrategia de entornos: development, staging y production.
2. Definir configuraciones separadas para cada app web.
3. Preparar Firebase Hosting para múltiples sitios de forma profesional.
4. Revisar dominios, DNS y routing de SPA.

### Entregables
- Configuración de entorno separada por ambiente.
- plan de despliegue para admin-web y user-web.

## Fase 3 — Rendimiento y optimización web
### Prioridad: Media

### Objetivos
- Reducir el tamaño de los bundles y mejorar la experiencia de carga.
- Preparar las apps para una producción más estable.

### Tareas principales
1. Revisar budgets de Angular y ajustar compresión/optimización.
2. Mejorar lazy loading y carga diferida de módulos pesados.
3. Revisar dependencias innecesarias y modularizar componentes.
4. Probar rendimiento en producción en dispositivos modestos.

### Entregables
- Builds más ligeros y más eficientes.
- Menor riesgo de degradación de rendimiento.

## Fase 4 — Firestore indexes y consultas productivas
### Prioridad: Media

### Objetivos
- Asegurar que las consultas más importantes no fallen por falta de índices.
- Preparar el backend para crecimiento real.

### Tareas principales
1. Identificar las consultas más frecuentes en admin-web y user-web.
2. Añadir índices recomendados en [firestore.indexes.json](../firestore.indexes.json).
3. Revisar si las consultas realizadas desde Angular y desde funciones futuras necesitan ordenamientos o filtros compuestos.

### Entregables
- Índices listos para producción.
- Menor riesgo de errores operativos por consultas no indexadas.

## Fase 5 — Preparación para Cloud Functions
### Prioridad: Media

### Objetivos
- Mantener el backend listo para migrar a Cloud Functions cuando el proyecto esté listo para asumir costos.
- Reducir la necesidad de reescritura futura.

### Tareas principales
1. Mantener la lógica de negocio en un formato modular y desacoplado.
2. Separar claramente reglas de negocio, transformaciones y acceso a datos.
3. Asegurar que los triggers y las funciones puedan evolucionar con claridad.
4. Documentar qué procesos deberían moverse a Functions cuando sea el momento.

### Entregables
- Base de backend preparada para evolución.
- Lista de candidatos a migrar a Cloud Functions.

## Fase 6 — Observabilidad y operaciones
### Prioridad: Media

### Objetivos
- Ser capaz de detectar y responder rápidamente a errores en producción.

### Tareas principales
1. Añadir logging estructurado.
2. Configurar seguimiento de errores.
3. Definir métricas mínimas de uso y estabilidad.
4. Preparar un flujo de rollback y recuperación.

### Entregables
- Mejor visibilidad del sistema en producción.
- Menor tiempo de respuesta ante incidentes.

## Avances implementados
- Reglas de Firestore reforzadas y más alineadas con un modelo de producción.
- Entornos separados para development, staging y production en las apps web.
- Índices base añadidos para consultas críticas de rutas y paradas.
- Build de producción validada para admin-web.
- Logging estructurado y un endpoint de salud básico añadidos a las Cloud Functions.
- Checklist de despliegue preparado para Firebase Hosting y configuración operativa en [docs/deployment-checklist.md](deployment-checklist.md).

## Recomendación inicial
Sugerencia de ejecución en orden de prioridad:

1. Seguridad de Firestore.
   - Definir reglas de acceso por rol.
   - Reducir permisos innecesarios.
   - Asegurar que los datos sensibles solo sean accesibles por usuarios autorizados.

2. Entornos de producción.
   - Separar development, staging y production.
   - Preparar configuraciones específicas para cada app web y para Firebase.
   - Definir un flujo de despliegue claro y repetible.

3. Índices y consultas.
   - Identificar las consultas más críticas y más usadas.
   - Añadir índices en Firestore para evitar errores operativos.
   - Revisar si las consultas necesitan filtros compuestos o ordenamientos específicos.

4. Optimización de bundles.
   - Reducir el tamaño de los paquetes de las apps web.
   - Mejorar el rendimiento inicial y la experiencia en producción.
   - Revisar budgets, lazy loading y dependencias pesadas.

5. Preparación para Cloud Functions.
   - Mantener la lógica de negocio modular y desacoplada.
   - Preparar la base para mover procesos a Functions cuando el costo y el volumen lo justifiquen.
   - Evitar acoplar el negocio a la capa cliente cuando ya exista una oportunidad real de backend.

## Criterios de éxito
- El sistema puede exponerse a producción con reglas de seguridad claras.
- Los entornos quedan separados y documentados.
- Las consultas críticas funcionan sin depender de índices improvisados.
- Las apps web cargan de forma más eficiente.
- La lógica de negocio está preparada para evolucionar hacia Cloud Functions sin reescrituras mayores.

## Nota sobre costo
Cloud Functions puede agregarse más adelante cuando el sistema tenga un volumen de uso suficiente para justificarlo. La preparación técnica no debe depender del costo; debe hacerse de manera modular para que la migración sea simple cuando sea el momento adecuado.
