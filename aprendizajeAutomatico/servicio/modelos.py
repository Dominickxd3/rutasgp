"""Punto único donde se conectará el modelo entrenado."""

from typing import Protocol

from .contratos import EstadoModelo, PrediccionDuracion, SolicitudDuracion


class ModeloDuracion(Protocol):
    estado: EstadoModelo

    def predecir(self, solicitud: SolicitudDuracion) -> PrediccionDuracion: ...


def cargar_modelo() -> ModeloDuracion | None:
    """Todavía no hay un modelo validado: devolver None evita predicciones inventadas."""
    return None
