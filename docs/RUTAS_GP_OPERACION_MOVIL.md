# Operación móvil de RUTAS GP

## Entregas sin internet

Aplicar `database/023_entregas_moviles.sql` en la base operativa antes de desplegar el API.
La app guarda primero la entrega en SQLite y reintenta `POST /api/mobile/deliveries/batch`
al reconectar el servicio de seguimiento o volver a iniciar sesión. El token móvil debe
corresponder al mismo celular. La respuesta confirma los identificadores persistidos o ya existentes.
El servidor conserva el resultado, la posición reciente cuando existe, la última ubicación real
conocida y la última ya confirmada por el servidor, diferenciadas en `datos_json`.
Fotos y firmas se guardan en el almacenamiento privado de la app, en `files/evidencias/`.
La entrega recibida se consulta en `dbo.GPS_EntregasMoviles`.

## Monitoreo

En **Monitoreo → Flota** está el mapa de celulares. En **Monitoreo → Celulares**
aparece una alerta visual cuando un celular activo y asignado lleva 10 minutos o más
sin una posición reciente. La lista se actualiza cada 30 segundos. El indicador muestra
la falta de posiciones recibidas, que también puede deberse a problemas de cobertura.

Aplicar también `database/024_estados_ubicacion_moviles.sql`. La app registra cambios
de ubicación y permisos y los reporta por `POST /api/mobile/device/location-states`.
La lista conserva el último incidente aunque el GPS vuelva a habilitarse.
El aviso de apagado o reinicio depende de que Android entregue el evento al servicio.
Si no consigue enviarlo en ese momento, la app lo intenta al reconectar. Un equipo
apagado de golpe o desconectado puede generar únicamente la alerta por falta de posiciones.

## Publicar una actualización

Configurar `RUTAS_GP_UPDATES_DIR` con una carpeta absoluta fuera del directorio web y
del repositorio. El servidor solo ofrece `latest.json` y los APK con nombre
`RUTAS-GP-<versionCode>.apk` en `/rutas-gp-updates/`. Esos archivos son descargables
mediante HTTPS sin autenticación. Guardar en esta carpeta únicamente la versión pública
del paquete firmado y su manifiesto.

1. Compilar y firmar el APK de producción con la misma llave y un `versionCode` mayor.
2. Copiar, por ejemplo, `RUTAS-GP-3.apk` a la carpeta de actualizaciones.
3. Publicar al final `latest.json` con `{"versionCode":3,"versionName":"1.0"}` en UTF-8.
4. Verificar el botón de descarga en **Monitoreo → Celulares**. Una app de producción
   que ya incluya el aviso de actualización lo mostrará al volver a abrirla si el manifiesto
   anuncia una versión superior. Android solicita que el usuario confirme la instalación.

Para validar la sincronización, confirmar una entrega de prueba sin red, restaurar la conexión
y comprobar que aparece una sola fila en `dbo.GPS_EntregasMoviles`. Revisar los campos
`lastKnown` y `lastSent` con un celular que haya guardado y sincronizado posiciones.
