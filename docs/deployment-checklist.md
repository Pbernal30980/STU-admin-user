# Checklist de despliegue para producción

## 1. Preflight
- [ ] Confirmar que los proyectos Firebase de staging y production existen.
- [ ] Verificar que los dominios deseados estén registrados y apuntando a Firebase Hosting.
- [ ] Confirmar que los archivos de entorno contienen valores reales y no placeholders.
- [ ] Validar que las reglas de Firestore estén desplegadas en el proyecto correcto.
- [ ] Validar que los índices de Firestore estén aplicados.

## 2. Configuración de entornos
- [ ] Completar los valores de Firebase en [apps/admin-web/src/environments/environment.prod.ts](../apps/admin-web/src/environments/environment.prod.ts).
- [ ] Completar los valores de Firebase en [apps/user-web/src/environments/environment.prod.ts](../apps/user-web/src/environments/environment.prod.ts).
- [ ] Revisar endpoints backend reales para producción.
- [ ] Definir si staging usará el mismo proyecto o uno independiente.

## 3. Despliegue web
- [ ] Ejecutar la build de producción para admin-web.
- [ ] Ejecutar la build de producción para user-web.
- [ ] Ejecutar el script de despliegue de Hosting o el comando equivalente.
- [ ] Desplegar el sitio admin con Firebase Hosting.
- [ ] Desplegar el sitio user con Firebase Hosting.
- [ ] Validar que el routing SPA funcione correctamente.

## 4. Post-despliegue
- [ ] Comprobar autenticación y acceso por roles.
- [ ] Confirmar que las consultas principales a Firestore responden correctamente.
- [ ] Revisar logs de Functions y errores en producción.
- [ ] Definir un plan de rollback simple si aparece un problema.
