import { BadRequestException } from '@nestjs/common';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROLES = 24;
const MAX_FOTOS_POR_CONTROL = 4;
const RESPUESTAS = new Set(['YES', 'NO', 'NA', '']);

export interface FotoEsperada { id: string; control: number }
export interface Inspeccion {
  id: string;
  fechaOperativa: string;
  placa: string;
  unidadId: number;
  iniciada: Date;
  cerrada: Date;
  usuario: string;
  dni: string;
  inspector: string;
  hallazgos: number;
  riesgos: number;
  fotos: FotoEsperada[];
  json: string;
}

type Fila = Record<string, unknown>;

function exigir(condicion: unknown, mensaje: string): asserts condicion {
  if (!condicion) throw new BadRequestException(mensaje);
}
const objeto = (value: unknown): value is Fila => !!value && typeof value === 'object' && !Array.isArray(value);

function texto(value: unknown, limite: number, campo: string): string {
  exigir(typeof value === 'string' && value.trim() && value.length <= limite, `${campo} inválido.`);
  return value.trim();
}
function momento(value: unknown, campo: string): Date {
  exigir(typeof value === 'number' && Number.isSafeInteger(value)
    && value >= Date.UTC(2020, 0, 1) && value <= Date.UTC(9999, 11, 31), `${campo} inválida.`);
  return new Date(value);
}

export function leerUuid(value: unknown, campo: string): string {
  exigir(typeof value === 'string' && UUID.test(value), `${campo} inválido.`);
  return value.toLowerCase();
}

/** Inspección cerrada tal como la guardó el celular. No se corrige nada: si no cuadra, se rechaza. */
export function leerInspeccion(body: unknown, deviceId: string): Inspeccion {
  exigir(objeto(body), 'Inspección inválida.');
  const id = leerUuid(body.id, 'Identificador');
  exigir(body.deviceId === deviceId, 'La inspección es de otro celular.');
  const fecha = texto(body.operationalDate, 10, 'Jornada');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(fecha) && new Date(`${fecha}T00:00:00Z`).toJSON()?.startsWith(fecha), 'Jornada inválida.');
  exigir(typeof body.unitId === 'number' && Number.isSafeInteger(body.unitId)
    && body.unitId > 0 && body.unitId <= 2_147_483_647, 'Unidad inválida.');
  exigir(objeto(body.inspector) && /^\d{8}$/.test(String(body.inspector.dni)), 'Falta identificar a quien inspecciona.');
  exigir(objeto(body.answers), 'Respuestas inválidas.');

  let hallazgos = 0;
  let riesgos = 0;
  const fotos: FotoEsperada[] = [];
  for (const [clave, respuesta] of Object.entries(body.answers)) {
    const control = Number(clave);
    exigir(Number.isInteger(control) && control >= 1 && control <= CONTROLES && objeto(respuesta)
      && RESPUESTAS.has(String(respuesta.answer ?? '')), 'Respuesta inválida.');
    if (respuesta.answer === 'NO' || respuesta.risk === true) hallazgos += 1;
    if (respuesta.risk === true) riesgos += 1;
    const lista = respuesta.photos ?? [];
    exigir(Array.isArray(lista) && lista.length <= MAX_FOTOS_POR_CONTROL, 'Fotografías inválidas.');
    for (const foto of lista) fotos.push({ id: leerUuid(foto, 'Fotografía'), control });
  }
  exigir(new Set(fotos.map((foto) => foto.id)).size === fotos.length, 'Hay fotografías repetidas.');

  const iniciada = momento(body.startedAt, 'Hora de inicio');
  const cerrada = momento(body.completedAt, 'Hora de cierre');
  return {
    id, fechaOperativa: fecha, unidadId: body.unitId, iniciada, cerrada, hallazgos, riesgos, fotos,
    placa: texto(body.plate, 15, 'Placa'),
    usuario: texto(body.userId, 128, 'Usuario'),
    dni: String(body.inspector.dni),
    inspector: `${texto(body.inspector.nombres, 100, 'Nombre')} ${texto(body.inspector.apellidos, 99, 'Apellido')}`,
    json: JSON.stringify(body),
  };
}

export function esJpeg(value: unknown): value is Buffer {
  return Buffer.isBuffer(value) && value.length > 4
    && value[0] === 0xff && value[1] === 0xd8 && value[2] === 0xff;
}
