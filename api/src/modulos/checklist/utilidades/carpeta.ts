import { join } from 'node:path';

import { ANCHO_UTIL, Pdf, type Celda } from './pdf';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

interface Respuesta {
  answer?: string; observation?: string; risk?: boolean; photos?: string[]; reading?: string;
  reasons?: string[]; equipment?: boolean | null;
}
interface Control { number: number; section: string; name: string; criticality?: string }
export interface Registro {
  id: string; plate: string; operationalDate: string; startedAt: number; completedAt: number;
  departure?: string; padlocks?: string; notes?: string; userId: string;
  inspector: { dni: string; nombres: string; apellidos: string; cargo?: string; area?: string };
  answers: Record<string, Respuesta>; catalog?: Control[]; signature?: number[][][];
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
const nombre = (r: Registro) => `${r.inspector.nombres} ${r.inspector.apellidos}`.trim();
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

function observacion(control: Control, a: Respuesta, candados: string): string {
  return [
    a.risk ? 'RIESGO INMEDIATO' : '',
    control.number === 16 ? `Cantidad: ${candados || 'sin registrar'}` : '',
    a.reasons?.length ? a.reasons.join(', ') : '',
    a.observation ?? '',
    a.reading ? `Temperatura: ${a.reading} °C` : '',
    a.equipment === false ? 'Sin equipo de frío' : '',
    a.photos?.length ? `Fotos: ${a.photos.length}` : '',
  ].map((t) => t.trim().replace(/\.+$/, '')).filter(Boolean).join('. ');
}

/** Hoja técnica con cada control marcado y la firma. Las fotos van aparte. */
export function pdfInspeccion(r: Registro): Buffer {
  const pdf = new Pdf();
  const controles = catalogo(r);
  const contar = (valor: string) => controles.filter((c) => r.answers[String(c.number)]?.answer === valor).length;
  const riesgos = Object.values(r.answers).filter((a) => a.risk).length;

  pdf.fila([{ texto: 'CHECKLIST TÉCNICO PRE-USO DE VEHÍCULO', ancho: ANCHO_UTIL, negrita: true, centrada: true, fondo: 0.88 }], 13);
  const datos = (a: string, b: string, c: string, d: string) => pdf.fila([
    { texto: a, ancho: 84, negrita: true, fondo: 0.95 }, { texto: b, ancho: 200 },
    { texto: c, ancho: 84, negrita: true, fondo: 0.95 }, { texto: d, ancho: ANCHO_UTIL - 368 },
  ]);
  datos('Placa', r.plate, 'Fecha', r.operationalDate.split('-').reverse().join('/'));
  datos('Realizado por', nombre(r), 'DNI', r.inspector.dni);
  datos('Cargo', r.inspector.cargo || '-', 'Área', r.inspector.area || '-');
  datos('Inicio', fechaHora(r.startedAt), 'Cierre', fechaHora(r.completedAt));
  datos('Salida prevista', r.departure || '-', 'Cuenta usada', r.userId);
  pdf.espacio(8);

  const anchos = [24, 190, 44, 26, 26, 28];
  const resto = ANCHO_UTIL - anchos.reduce((suma, valor) => suma + valor, 0);
  const encabezado = () => pdf.fila(['N.º', 'Control', 'Criticidad', 'SÍ', 'NO', 'N/A', 'Observación'].map((texto, i): Celda => ({
    texto, ancho: anchos[i] ?? resto, negrita: true, centrada: true, fondo: 0.88,
  })), 7.5);
  pdf.reservar(60);
  encabezado();
  let seccion = '';
  controles.forEach((control, i) => {
    if (control.section !== seccion) {
      seccion = control.section;
      // El título de la sección nunca queda solo al final de la página.
      if (pdf.reservar(50)) encabezado();
      pdf.fila([{ texto: seccion, ancho: ANCHO_UTIL, negrita: true, fondo: 0.95 }]);
    }
    const a = r.answers[String(control.number)] ?? {};
    const falla = a.answer === 'NO';
    const marca = (valor: string): Celda => ({
      texto: a.answer === valor ? 'X' : '', ancho: valor === 'NA' ? anchos[5] : 26, negrita: true, centrada: true, fondo: falla ? 0.9 : undefined,
    });
    pdf.fila([
      { texto: String(i + 1), ancho: anchos[0], centrada: true },
      { texto: control.name, ancho: anchos[1], negrita: falla },
      { texto: (control.criticality ?? '-').toLowerCase().replace(/^./, (l) => l.toUpperCase()), ancho: anchos[2], centrada: true },
      marca('YES'), marca('NO'), marca('NA'),
      { texto: observacion(control, a, r.padlocks ?? ''), ancho: resto, negrita: !!a.risk },
    ], 8, encabezado);
  });
  pdf.espacio(8);
  pdf.fila([
    { texto: `Conformes: ${contar('YES')}`, ancho: ANCHO_UTIL / 4 }, { texto: `Con falla: ${contar('NO')}`, ancho: ANCHO_UTIL / 4, negrita: contar('NO') > 0 },
    { texto: `Riesgo inmediato: ${riesgos}`, ancho: ANCHO_UTIL / 4, negrita: riesgos > 0 }, { texto: `No aplica: ${contar('NA')}`, ancho: ANCHO_UTIL / 4 },
  ]);
  if (r.notes) {
    pdf.fila([{ texto: 'Observaciones generales', ancho: 120, negrita: true, fondo: 0.95 }, { texto: r.notes, ancho: ANCHO_UTIL - 120 }]);
  }
  // Título, recuadro y nombre siempre en la misma página.
  pdf.reservar(140);
  pdf.espacio(8);
  pdf.texto('Firma de quien inspecciona', 9.5, true);
  pdf.firma(r.signature ?? [], 210, 88);
  pdf.texto(`${nombre(r)} · DNI ${r.inspector.dni}`);
  pdf.texto('Constancia interna de revisión, no firma digital certificada. No autoriza la salida.', 7.5);
  return pdf.generar(`Registro ${r.id}`);
}
