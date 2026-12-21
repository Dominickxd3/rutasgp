# Aprendizaje automático

Servicio aparte en FastAPI. Está definido y probado, pero **sin modelo**: mientras no haya uno validado
responde 503 y la web no muestra predicciones.

## Primera predicción prevista

Duración de un recorrido, calculada al salir de la sede. La solicitud solo acepta datos conocidos en ese momento;
usar algo posterior (paradas o kilómetros reales) daría resultados falsamente buenos.

## Datos para entrenar

- Fuente: recorridos cerrados de `GPS_Recorridos`, leídos en modo consulta. El servicio no escribe en la base.
- Excluir los recorridos con baja cobertura GPS, los que no tienen salida observada y los `CEL-` (son celulares).
- Corregir antes los relojes adelantados, igual que lo hace la API (`api/src/comun/gps/clock-offset.ts`).

## Cuándo se puede activar

1. Separar por fecha: entrenar con los días antiguos y evaluar con los recientes, nunca al azar.
2. Superar a la referencia simple (la mediana de duración del mismo camión) en error absoluto medio.
3. Guardar la versión, el periodo de datos y el error obtenido, para poder citarlos en la tesis.
4. Conectar el modelo en `servicio/modelos.py` y poner `ML_ENABLED=true` en `api/.env`.

## Uso local

```powershell
uv run uvicorn servicio.main:app --port 8010
```

```powershell
uv run pytest
```

Escucha solo en este equipo. La web nunca lo llama directamente: pasa por la API.
