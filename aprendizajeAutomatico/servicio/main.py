from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException

from .contratos import EstadoModelo, PrediccionDuracion, SolicitudDuracion
from .modelos import ModeloDuracion, cargar_modelo

app = FastAPI(title="Aprendizaje automático - Distribución de rutas")
_modelo = cargar_modelo()


def obtener_modelo() -> ModeloDuracion | None:
    return _modelo


Modelo = Annotated[ModeloDuracion | None, Depends(obtener_modelo)]


@app.get("/salud")
def salud() -> dict[str, str]:
    return {"estado": "ok"}


@app.get("/modelos/duracion-recorrido")
def estado_modelo(modelo: Modelo) -> EstadoModelo:
    return modelo.estado if modelo else EstadoModelo(disponible=False)


@app.post("/predicciones/duracion-recorrido")
def predecir_duracion(solicitud: SolicitudDuracion, modelo: Modelo) -> PrediccionDuracion:
    if modelo is None:
        raise HTTPException(status_code=503, detail="Todavía no hay un modelo entrenado y validado.")
    return modelo.predecir(solicitud)
