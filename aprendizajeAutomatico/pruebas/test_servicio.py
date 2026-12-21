import pytest
from fastapi.testclient import TestClient

from servicio.contratos import EstadoModelo, PrediccionDuracion
from servicio.main import app, obtener_modelo

SOLICITUD = {
    "idVehiculo": 9,
    "idSede": 1,
    "salidaUtc": "2026-12-18T11:00:00Z",
    "pedidosPlanificados": 12,
    "pesoKg": 850.5,
}


@pytest.fixture
def cliente():
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_sin_modelo_no_inventa_una_prediccion(cliente):
    assert cliente.get("/salud").json() == {"estado": "ok"}
    assert cliente.get("/modelos/duracion-recorrido").json()["disponible"] is False
    assert cliente.post("/predicciones/duracion-recorrido", json=SOLICITUD).status_code == 503


@pytest.mark.parametrize("cambio", [{"pesoKg": -1}, {"salidaUtc": "2026-12-18T11:00:00"}, {"llegadaUtc": "2026-12-18T15:00:00Z"}])
def test_rechaza_datos_invalidos_o_posteriores_a_la_salida(cliente, cambio):
    assert cliente.post("/predicciones/duracion-recorrido", json=SOLICITUD | cambio).status_code == 422


def test_usa_el_modelo_cuando_exista(cliente):
    class ModeloDePrueba:
        estado = EstadoModelo(disponible=True, version="prueba")

        def predecir(self, solicitud):
            return PrediccionDuracion(duracionSegundos=3600, minimoSegundos=3000, maximoSegundos=4200, versionModelo="prueba")

    app.dependency_overrides[obtener_modelo] = lambda: ModeloDePrueba()
    respuesta = cliente.post("/predicciones/duracion-recorrido", json=SOLICITUD)
    assert respuesta.status_code == 200
    assert respuesta.json()["versionModelo"] == "prueba"
