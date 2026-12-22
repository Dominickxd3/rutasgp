import { notify } from '../../../compartido/alertas/alerts.store';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { avisoDeCambio } from '../utilidades/avisos-geocerca';

interface Recargable { reload: () => void }
interface Borrador { id: string | null; discard: () => void }

/** Lo que otra persona hace con las geocercas se ve aquí al momento, con su aviso. */
export function useGeocercasEnVivo(clientes: Recargable, sedes: Recargable, borrador: Borrador): void {
  useCambios(['geocercas', 'sedes'], (cambios) => {
    for (const cambio of cambios) {
      const editando = cambio.id !== undefined && cambio.id === borrador.id;
      // Una anulada no se puede seguir editando: guardarla la volvería a activar
      if (editando && cambio.accion === 'DESACTIVAR') borrador.discard();
      const aviso = avisoDeCambio(cambio, editando);
      if (aviso) notify(aviso);
    }
    // Sin cambios concretos se perdió el hilo: se vuelve a leer todo
    if (!cambios.length || cambios.some(({ tema }) => tema === 'geocercas')) clientes.reload();
    if (!cambios.length || cambios.some(({ tema }) => tema === 'sedes')) sedes.reload();
  });
}
