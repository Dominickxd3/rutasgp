import { BadRequestException } from '@nestjs/common';

import type { Registro } from './carpeta';

const MAX_DIAS = 92;
const DIA_MS = 86_400_000;

export interface ControlConsultado {
  position: number; section: string; name: string; criterion: string; criticality: string;
  answer: 'YES' | 'NO' | 'NA' | ''; risk: boolean; detail: string; photos: Array<{ id: string; received: boolean }>;
}
export interface RegistroConsultado {
  startedAt: number; completedAt: number; account: string; departure: string; notes: string;
  number: number; reason: string;
  inspector: { name: string; dni: string; position: string; area: string };
  controls: ControlConsultado[]; signature: number[][][];
}

const texto = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

function dia(value: unknown, campo: string): number {
  const ms = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) throw new BadRequestException(`La fecha «${campo}» no es válida.`);
  return ms;
}

/** Rango de jornadas, ambas incluidas. */
export function leerRango(desde: unknown, hasta: unknown): { desde: string; hasta: string } {
  const inicio = dia(desde, 'desde');
  const fin = dia(hasta, 'hasta');
  if (inicio > fin) throw new BadRequestException('La fecha inicial es posterior a la final.');
  if ((fin - inicio) / DIA_MS >= MAX_DIAS) throw new BadRequestException(`Elige como máximo ${MAX_DIAS} días.`);
  return { desde: desde as string, hasta: hasta as string };
}

export function leerPlaca(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Z0-9-]{1,15}$/i.test(value)) throw new BadRequestException('La placa no es válida.');
  return value;
}

/** Lo que guardó el celular, listo para mostrarse. La numeración es la misma del PDF y de la app. */
export function leerRegistro(registro: Registro & { numeroDelDia?: number; motivo?: string }, recibidas: Iterable<string>): RegistroConsultado {
  const llegaron = new Set([...recibidas].map((id) => id.toLowerCase()));
  const catalogo: Array<{ number: number; section: string; name: string; criterion?: string; criticality?: string }> =
    Array.isArray(registro.catalog) && registro.catalog.length > 0 ? registro.catalog
      : Object.keys(registro.answers).map((clave) => ({ number: Number(clave), section: 'Controles', name: `Control ${clave}` }));
  return {
    startedAt: registro.startedAt, completedAt: registro.completedAt,
    account: texto(registro.userId), departure: texto(registro.departure), notes: texto(registro.notes),
    number: Number(registro.numeroDelDia) || 1, reason: texto(registro.motivo),
    inspector: {
      name: `${texto(registro.inspector.nombres)} ${texto(registro.inspector.apellidos)}`.trim(),
      dni: texto(registro.inspector.dni), position: texto(registro.inspector.cargo), area: texto(registro.inspector.area),
    },
    signature: Array.isArray(registro.signature) ? registro.signature : [],
    controls: catalogo.map((control, indice) => {
      const respuesta = registro.answers[String(control.number)] ?? {};
      return {
        position: indice + 1, section: texto(control.section), name: texto(control.name),
        criterion: texto(control.criterion), criticality: texto(control.criticality),
        answer: (respuesta.answer ?? '') as ControlConsultado['answer'], risk: respuesta.risk === true,
        detail: [
          control.number === 16 ? `Cantidad: ${texto(registro.padlocks) || 'sin registrar'}` : '',
          (respuesta.reasons ?? []).join(', '), texto(respuesta.observation),
          texto(respuesta.reading) && `Temperatura: ${texto(respuesta.reading)} °C`,
          respuesta.equipment === false ? 'Sin equipo de frío' : '',
        ].map((parte) => parte.trim().replace(/\.+$/, '')).filter(Boolean).join('. '),
        photos: (respuesta.photos ?? []).map((id) => ({ id: id.toLowerCase(), received: llegaron.has(id.toLowerCase()) })),
      };
    }),
  };
}
