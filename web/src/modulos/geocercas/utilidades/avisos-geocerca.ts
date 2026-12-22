import type { AlertInput } from '../../../compartido/alertas/alerts.store';
import type { Cambio } from '../../../compartido/tiempoReal/cambio.types';

const HECHO = { CREAR: 'creó', MODIFICAR: 'guardó cambios en', ACTIVAR: 'activó', DESACTIVAR: 'anuló' } as const;

/** Aviso para quien no hizo el cambio. `editando`: es la geocerca que tiene abierta en el editor. */
export function avisoDeCambio({ accion, nombre, usuario, porErp, cliente }: Cambio, editando = false): AlertInput | null {
  if (!accion) return null;
  const quien = usuario ?? 'Otra persona';
  if (accion === 'IMPORTAR') {
    return { tone: 'info', title: `${quien} importó ${nombre} ${nombre === '1' ? 'ubicación' : 'ubicaciones'}` };
  }
  if (accion === 'CLIENTE_ANULADO' || accion === 'CLIENTE_ACTIVADO') {
    const anulado = accion === 'CLIENTE_ANULADO';
    return { tone: anulado ? 'warning' : 'success', title: `${cliente ?? 'Un cliente'} se ${anulado ? 'anuló' : 'activó'} en el ERP`,
      text: `«${nombre}» sigue activa con sus otros clientes.` };
  }
  const tone = accion === 'DESACTIVAR' || editando ? 'warning' : accion === 'MODIFICAR' ? 'info' : 'success';
  const title = porErp
    ? `Geocerca «${nombre}» ${accion === 'ACTIVAR' ? 'habilitada' : 'inhabilitada'}`
    : `${quien} ${HECHO[accion]} «${nombre}»`;
  const text = editando
    ? accion === 'DESACTIVAR' ? 'La tenías abierta: se cerró el editor y tus cambios no se guardaron.'
      : 'La tienes abierta. Si guardas, quedará tu versión; si descartas, quedará la de esa persona.'
    : porErp ? `El cliente se ${accion === 'ACTIVAR' ? 'activó' : 'anuló'} en el ERP.` : undefined;
  return { tone, title, text };
}
