import type { CamionPorConfirmar } from '../tipos/programacion.types';

export const numeroDeOrden = (anio: number, correlativo: number) => `OD-${anio}-${String(correlativo).padStart(4, '0')}`;

/** Solo números ya validados: no necesita escapar nada. */
export const camionesXml = (camiones: CamionPorConfirmar[]) => `<camiones>${camiones.map(({ vehicleId, departureId, orders }) =>
  `<c v="${vehicleId}" s="${departureId}">${orders.map((id) => `<p>${id}</p>`).join('')}</c>`).join('')}</camiones>`;
