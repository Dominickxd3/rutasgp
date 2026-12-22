/** Autor de los cambios que hace el sistema al seguir el estado del cliente en el ERP. */
export const USUARIO_ERP = 'ERP (automático)';

export interface GeocercaVinculada {
  activa: boolean;
  /** Quién la activó o anuló por última vez, según el historial. */
  ultimoCambioDe: string | null;
}

/**
 * Qué hacer con la geocerca según el estado de sus clientes en el ERP. Sigue activa mientras quede
 * uno activo. Un estado sin valor es que el ERP no lo informó: ante la duda no se anula nada. Lo que
 * anuló una persona no se reactiva solo.
 */
export function cambioPorErp(geocerca: GeocercaVinculada, anulados: Array<boolean | undefined>): 'ACTIVAR' | 'DESACTIVAR' | null {
  if (geocerca.activa) return anulados.length > 0 && anulados.every((anulado) => anulado === true) ? 'DESACTIVAR' : null;
  return geocerca.ultimoCambioDe === USUARIO_ERP && anulados.includes(false) ? 'ACTIVAR' : null;
}
