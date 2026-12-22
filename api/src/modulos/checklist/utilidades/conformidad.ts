import { BadRequestException } from '@nestjs/common';

export interface Conformidad { usuario: string; nombre: string; observacion: string; firma: number[][][]; firmada: number }

const MAX_TRAZOS = 100;
const MAX_PUNTOS = 10_000;

const coordenada = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

/** Firma dibujada (coordenadas de 0 a 1) y observación opcional. */
export function leerFirma(body: unknown): { firma: number[][][]; observacion: string } {
  const { firma, observacion = '' } = (body ?? {}) as { firma?: unknown; observacion?: unknown };
  if (typeof observacion !== 'string' || observacion.length > 500) throw new BadRequestException('Observación inválida.');
  const valida = Array.isArray(firma) && firma.length > 0 && firma.length <= MAX_TRAZOS
    && firma.every((trazo) => Array.isArray(trazo) && trazo.length > 1
      && trazo.every((p) => Array.isArray(p) && p.length === 2 && p.every(coordenada)))
    && firma.reduce((suma: number, trazo: unknown[]) => suma + trazo.length, 0) <= MAX_PUNTOS;
  if (!valida) throw new BadRequestException('Falta la firma del supervisor.');
  const redondeada = (firma as number[][][]).map((trazo) => trazo.map((p) => p.map((v) => Math.round(v * 10_000) / 10_000)));
  return { firma: redondeada, observacion: observacion.trim() };
}
