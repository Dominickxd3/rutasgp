"""Datos que entran y salen del servicio. La API en NestJS usa los mismos nombres."""

from datetime import datetime

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class SolicitudDuracion(BaseModel):
    """Solo lo que se conoce al salir de la sede; nada que ocurra después."""

    model_config = ConfigDict(extra="forbid")

    idVehiculo: int = Field(gt=0)
    idSede: int = Field(gt=0)
    salidaUtc: AwareDatetime
    pedidosPlanificados: int = Field(ge=0)
    pesoKg: float = Field(ge=0)


class PrediccionDuracion(BaseModel):
    duracionSegundos: int = Field(gt=0)
    minimoSegundos: int = Field(ge=0)
    maximoSegundos: int = Field(gt=0)
    versionModelo: str


class EstadoModelo(BaseModel):
    disponible: bool
    version: str | None = None
    entrenadoUtc: datetime | None = None
