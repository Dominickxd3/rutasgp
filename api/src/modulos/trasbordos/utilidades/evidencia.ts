import type { AvisoTrasbordo, TipoFoto, TipoTrasbordo, Trasbordo, TrasbordoCelular } from '../tipos/trasbordo.types';

/** Lo mínimo para dar por probado cada trasbordo. Las que se agreguen de más también se guardan. */
const EXIGIDAS: Record<TipoTrasbordo, TipoFoto[]> = {
  PROPIO: ['ENTREGA', 'RECEPCION'], CLIENTE: ['MERCADERIA', 'GUIA'], AGENCIA: ['MERCADERIA', 'COMPROBANTE'],
};
export const fotosDe = (tipo: TipoTrasbordo): TipoFoto[] => EXIGIDAS[tipo];
export const fotosQueFaltan = (tipo: TipoTrasbordo, fotos: Array<{ type: TipoFoto }>): TipoFoto[] =>
  EXIGIDAS[tipo].filter((exigida) => !fotos.some(({ type }) => type === exigida));

/** Lo que puede fotografiar cada camión: el que entrega y el que recibe no prueban lo mismo. */
export function fotosDelRol(tipo: TipoTrasbordo, rol: 'ENTREGA' | 'RECEPCION'): TipoFoto[] {
  return tipo === 'PROPIO' ? [rol] : rol === 'ENTREGA' ? EXIGIDAS[tipo] : [];
}

export function paraCelular(t: Trasbordo, vehiculo: number): TrasbordoCelular | null {
  const role = t.from.vehicleId === vehiculo ? 'ENTREGA' : t.to?.vehicleId === vehiculo ? 'RECEPCION' : null;
  if (!role || t.cancelled) return null;
  const photoTypes = fotosDelRol(t.type, role);
  return {
    id: t.id, type: t.type, role, at: t.at, fromPlate: t.from.plate, toPlate: t.to?.plate ?? t.plate, agency: t.agency,
    orders: t.orders.map(({ id, number, client }) => ({ id, number, client })),
    photoTypes, missingPhotos: photoTypes.filter((tipo) => t.missing.includes(tipo)),
    confirmPending: role === 'RECEPCION' && t.received === null,
  };
}

const RADIO_M = 6_371_000;
export function metrosEntre(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = (grados: number) => (grados * Math.PI) / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return Math.round(2 * RADIO_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/** Tiempo que se espera la evidencia antes de avisar. */
export const ESPERA_EVIDENCIA_MIN = 15;

/** Trasbordos que cumplieron la espera sin todas sus fotos. El aviso queda en el historial aunque lleguen después. */
export function avisosDeEvidencia(lista: Array<Trasbordo & { unitId: string }>): AvisoTrasbordo[] {
  return lista.flatMap((t): AvisoTrasbordo[] => {
    const limite = Date.parse(t.registeredAt) + ESPERA_EVIDENCIA_MIN * 60_000;
    const primeras = fotosDe(t.type).map((tipo) => Math.min(...t.photos.filter(({ type }) => type === tipo).map(({ at }) => Date.parse(at)), Infinity));
    const completa = Math.max(...primeras);
    const fin = Math.min(completa, t.cancelled ? Date.parse(t.cancelled.at) : Infinity);
    if (fin <= limite) return [];
    return [{ kind: 'trasbordo-evidencia', key: String(t.id), unitId: t.unitId, plate: t.from.plate, at: new Date(limite), orders: t.orders.length,
      to: t.to?.plate ?? t.agency ?? t.plate, status: Number.isFinite(fin) ? 'RESUELTO' : 'FALTA', resolvedAt: Number.isFinite(fin) ? new Date(fin) : null }];
  });
}
