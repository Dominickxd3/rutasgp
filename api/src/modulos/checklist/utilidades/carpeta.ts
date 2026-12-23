import { join } from 'node:path';

import type { Conformidad } from './conformidad';
import { LOGO } from './logo';
import { ANCHO_UTIL, leerJpeg, Pdf } from './pdf';
import type { Programado } from './programado';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

interface Respuesta {
  answer?: string; observation?: string; risk?: boolean; photos?: string[]; reading?: string;
  reasons?: string[]; equipment?: boolean | null;
}
interface Control { number: number; section: string; name: string; criterion?: string; criticality?: string }
export interface Registro {
  id: string; plate: string; operationalDate: string; startedAt: number; completedAt: number;
  departure?: string; padlocks?: string; notes?: string; userId: string;
  inspector: { dni: string; nombres: string; apellidos: string; cargo?: string; area?: string };
  answers: Record<string, Respuesta>; catalog?: Control[]; signature?: number[][][];
  /** 2 o más cuando otro conductor revisa el mismo camión ese día. */
  numeroDelDia?: number; motivo?: string;
}

/** Nombre válido para una carpeta o archivo de Windows; nunca sale de su carpeta. */
export function nombreSeguro(texto: string, limite = 60): string {
  return texto.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/\s+/g, ' ')
    .slice(0, limite).replace(/^[. ]+|[. ]+$/g, '') || 'SIN NOMBRE';
}
/** Perú no cambia de hora: siempre UTC-5. */
function enLima(ms: number): { fecha: string; hora: string } {
  const t = new Date(ms - 5 * 3_600_000).toISOString();
  return { fecha: t.slice(0, 10).split('-').reverse().join('/'), hora: t.slice(11, 16) };
}
const fechaHora = (ms: number) => `${enLima(ms).fecha} ${enLima(ms).hora}`;
export const nombre = (r: Registro) => `${r.inspector.nombres} ${r.inspector.apellidos}`.trim();
const catalogo = (r: Registro): Control[] => Array.isArray(r.catalog) && r.catalog.length > 0 ? r.catalog
  : Object.keys(r.answers).map((k) => ({ number: Number(k), section: 'Controles', name: `Control ${k}` }));

/** AFT-456 \ 2026-12 Diciembre \ 21 */
export function carpetaDelDia(raiz: string, placa: string, fechaOperativa: string): string {
  const [anio, mes, dia] = fechaOperativa.split('-');
  return join(raiz, nombreSeguro(placa.toUpperCase()), `${anio}-${mes} ${MESES[Number(mes) - 1]}`, dia);
}
/** La hora y la persona distinguen dos inspecciones del mismo camión en un día. */
const etiqueta = (r: Registro) => nombreSeguro(`${enLima(r.completedAt).hora.replace(':', '-')} ${nombre(r)}`);
export const nombrePdf = (r: Registro) => `Checklist ${etiqueta(r)}.pdf`;

/** El número coincide con el de la hoja y el de la app. */
export function rutaFoto(r: Registro, control: number, fotoId: string): string {
  const posicion = catalogo(r).findIndex((c) => c.number === control);
  const respuesta = r.answers[String(control)];
  const orden = (respuesta?.photos ?? []).findIndex((id) => id.toLowerCase() === fotoId.toLowerCase());
  const titulo = nombreSeguro(posicion < 0 ? `Control ${control}` : catalogo(r)[posicion].name, 50);
  const numero = String(posicion < 0 ? control : posicion + 1).padStart(2, '0');
  return join(`Fotos ${etiqueta(r)}`, `${numero} ${titulo}${respuesta?.answer === 'NO' ? ' - FALLA' : ''} (${orden + 1}).jpg`);
}

const esFalla = (a?: Respuesta) => a?.answer === 'NO' || a?.risk === true;
/** Identificadores de todas las fotos: cada una va en el PDF junto a su control. */
export function fotosDelPdf(r: Registro): string[] {
  return Object.values(r.answers).flatMap((a) => (a.photos ?? []).map((id) => id.toLowerCase()));
}
/** La app anota el motivo en las observaciones; aquí ya sale en el encabezado. */
function notasDelConductor(r: Registro): string {
  const automatica = `Checklist ${r.numeroDelDia} del día. Motivo: ${(r.motivo ?? '').toLowerCase()}.`;
  return (r.notes ?? '').replace(automatica, () => '').trim();
}

function observacion(control: Control, a: Respuesta, candados: string): string {
  return [
    control.number === 16 ? `Cantidad: ${candados || 'sin registrar'}` : '',
    a.reasons?.length ? a.reasons.join(', ') : '',
    a.observation ?? '',
    a.reading ? `Temperatura: ${a.reading} °C` : '',
    a.equipment === false ? 'Sin equipo de frío' : '',
  ].map((t) => t.trim().replace(/\.+$/, '')).filter(Boolean).join('. ');
}

/** Hoja técnica: resumen, cada control con sus fotos al lado y, al final, las firmas. */
export function pdfInspeccion(
  r: Registro, fotos: ReadonlyMap<string, Buffer> = new Map(), conformidad: Conformidad | null = null,
  programado: Programado | null = null,
): Buffer {
  const pdf = new Pdf();
  const controles = catalogo(r);
  const contar = (valor: string) => controles.filter((c) => r.answers[String(c.number)]?.answer === valor).length;
  const riesgos = Object.values(r.answers).filter((a) => a.risk).length;

  pdf.titulo('GRUPO PECUARIO', 'CHECKLIST TÉCNICO PRE-USO DE VEHÍCULO', leerJpeg(LOGO));
  const datos = (a: string, b: string, c: string, d: string) => pdf.fila([
    { texto: a, ancho: 84, negrita: true, fondo: 0.95 }, { texto: b, ancho: 200 },
    { texto: c, ancho: 84, negrita: true, fondo: 0.95 }, { texto: d, ancho: ANCHO_UTIL - 368 },
  ]);
  datos('Placa', r.plate, 'Fecha', r.operationalDate.split('-').reverse().join('/'));
  datos('Realizado por', nombre(r), 'DNI', r.inspector.dni);
  datos('Cargo', r.inspector.cargo || '-', 'Área', r.inspector.area || '-');
  datos('Inicio', fechaHora(r.startedAt), 'Cierre', fechaHora(r.completedAt));
  datos('Salida prevista', r.departure || '-', 'Cuenta usada', r.userId);
  if (programado) {
    datos('Programado', programado.chofer, '¿Coincide?',
      programado.coincide ? 'Sí' : `NO: lo hizo otra persona${programado.esAuxiliar ? ' (el auxiliar)' : ''}`);
  }
  if ((r.numeroDelDia ?? 1) > 1) datos('Checklist', `${r.numeroDelDia} del día`, 'Motivo', r.motivo || '-');
  pdf.fila([
    { texto: `Conformes: ${contar('YES')}`, ancho: ANCHO_UTIL / 4 }, { texto: `Con falla: ${contar('NO')}`, ancho: ANCHO_UTIL / 4, negrita: contar('NO') > 0 },
    { texto: `Riesgo inmediato: ${riesgos}`, ancho: ANCHO_UTIL / 4, negrita: riesgos > 0 }, { texto: `No aplica: ${contar('NA')}`, ancho: ANCHO_UTIL / 4 },
  ]);
  pdf.espacio(8);

  const anchos = [24, 165, 26, ANCHO_UTIL - 24 - 165 - 26 * 3];
  const encabezado = () => pdf.fila([
    { texto: 'N.º', ancho: anchos[0] }, { texto: 'Control', ancho: anchos[1] }, { texto: 'SÍ', ancho: anchos[2] },
    { texto: 'NO', ancho: anchos[2] }, { texto: 'N/A', ancho: anchos[2] }, { texto: 'Fotos', ancho: anchos[3] },
  ].map((celda) => ({ ...celda, negrita: true, centrada: true, fondo: 0.88 })), 7.5);
  encabezado();
  let seccion = '';
  controles.forEach((control, i) => {
    const a = r.answers[String(control.number)] ?? {};
    if (control.section !== seccion) {
      seccion = control.section;
      // El título de la sección nunca queda separado de su primer control.
      if (pdf.reservar(esFalla(a) ? 175 : 115)) encabezado();
      pdf.fila([{ texto: seccion, ancho: ANCHO_UTIL, negrita: true, fondo: 0.95 }]);
    }
    const criticidad = (control.criticality ?? '').toLowerCase();
    pdf.filaControl({
      numero: String(i + 1), nombre: control.name, falla: esFalla(a),
      detalle: [
        { texto: control.criterion ?? '' },
        { texto: criticidad ? `Criticidad ${criticidad}` : '' },
        { texto: a.risk ? 'RIESGO INMEDIATO' : '', negrita: true },
        { texto: observacion(control, a, r.padlocks ?? '') },
      ].filter((d) => d.texto),
      marcas: ['YES', 'NO', 'NA'].map((valor) => a.answer === valor),
      fotos: (a.photos ?? []).map((id) => {
        const datos = fotos.get(id.toLowerCase());
        return { foto: datos ? leerJpeg(datos) : null, aviso: datos ? 'No se pudo mostrar; véala en la carpeta.' : 'Pendiente de recibir del celular.' };
      }),
    }, anchos, encabezado);
  });
  pdf.espacio(8);
  const notas = notasDelConductor(r);
  if (notas) {
    pdf.fila([{ texto: 'Observaciones generales', ancho: 120, negrita: true, fondo: 0.95 }, { texto: notas, ancho: ANCHO_UTIL - 120 }]);
  }
  pdf.espacio(8);
  pdf.firmas([
    { titulo: 'Firma de quien inspecciona', trazos: r.signature ?? [], aviso: 'Sin firma',
      notas: [`${nombre(r)} · DNI ${r.inspector.dni}`, fechaHora(r.completedAt)] },
    { titulo: 'Conformidad del supervisor', trazos: conformidad?.firma ?? [], aviso: 'Pendiente de conformidad',
      notas: conformidad ? [conformidad.nombre, fechaHora(conformidad.firmada),
        conformidad.observacion && `Observación: ${conformidad.observacion}`] : [] },
  ]);
  pdf.texto('Constancia interna de revisión, no firma digital certificada. No autoriza la salida.', 7.5);
  return pdf.generar(`Registro ${r.id}`);
}
