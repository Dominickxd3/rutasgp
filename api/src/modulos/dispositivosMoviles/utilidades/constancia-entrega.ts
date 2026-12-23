import { LOGO } from '../../checklist/utilidades/logo';
import { leerJpeg, Pdf, type Foto } from '../../checklist/utilidades/pdf';

type Color = readonly [number, number, number];
export type Tono = 'verde' | 'ambar' | 'rojo' | 'gris';
export interface DatosConstancia {
  estado: { texto: string; tono: Tono };
  pedido: string; cliente: string; placa: string; fechaHora: string; receptor: string;
  fotos: Array<Foto | null>;
  /** undefined = aún no llega; null = llegó, pero no se puede mostrar. */
  firma: Foto | null | undefined;
  observaciones: string; coordenadas: string; precision: string;
  validacion: { texto: string; tono: Tono };
}

const X = 36;
const ANCHO = 523;
const TINTA: Color = [0.09, 0.09, 0.09];
const GRIS: Color = [0.42, 0.42, 0.45];
const LINEA: Color = [0.88, 0.88, 0.89];
const SUAVE: Color = [0.96, 0.96, 0.965];
const TONOS: Record<Tono, { fondo: Color; texto: Color }> = {
  verde: { fondo: [0.86, 0.97, 0.9], texto: [0.08, 0.47, 0.24] },
  ambar: { fondo: [1, 0.95, 0.8], texto: [0.6, 0.33, 0.03] },
  rojo: { fondo: [1, 0.89, 0.88], texto: [0.72, 0.11, 0.11] },
  gris: { fondo: [0.93, 0.93, 0.94], texto: TINTA },
};

/** Constancia de entrega: una hoja clara con las fotos, la firma y la ubicación. */
export class Constancia extends Pdf {
  escribir(d: DatosConstancia): Buffer {
    this.encabezado(d.estado);
    this.linea('Constancia de entrega', 14, true, 30);
    this.linea(`Pedido N.º ${d.pedido}`, 9, false, 20, GRIS);
    this.espacio(8);
    this.pareja(['Cliente', d.cliente], ['Vehículo', d.placa]);
    this.pareja(['Fecha y hora de entrega', d.fechaHora], ['Recibido por', d.receptor]);
    this.espacio(4);
    this.regla(X, ANCHO);
    this.evidencias(d.fotos);
    this.conformidad(d.firma, d.receptor);
    this.seccion('Información del registro', 90);
    this.registro('Observaciones', d.observaciones);
    this.registro('Coordenadas', d.coordenadas);
    this.registro('Precisión GPS', d.precision);
    this.registro('Validación geográfica', d.validacion.texto, d.validacion.tono);
    return this.generar('Sistema de distribución de rutas · Grupo Pecuario S.A.C.', true);
  }

  private encabezado(estado: DatosConstancia['estado']): void {
    this.espacio(40);
    const logo = leerJpeg(LOGO);
    if (logo) this.imagen(logo, X, this.y, 40, 40);
    this.palabra('GRUPO PECUARIO', X + 50, this.y + 22, 13, true);
    this.palabra('Distribución y logística', X + 50, this.y + 8, 9, false, GRIS);
    this.pildora(estado.texto, estado.tono, X + ANCHO, this.y + 14, true);
    this.espacio(10);
    this.dibujar(`${TINTA.join(' ')} RG 1.6 w ${X} ${this.y.toFixed(2)} m ${X + ANCHO} ${this.y.toFixed(2)} l S`);
  }

  private evidencias(fotos: Array<Foto | null>): void {
    const separacion = 12;
    const ancho = (ANCHO - separacion) / 2;
    const alto = 168;
    this.seccion('Evidencias fotográficas', fotos.length ? alto + 20 : 40);
    if (!fotos.length) return this.aviso('Fotos pendientes de recibir del celular.');
    for (let i = 0; i < fotos.length; i += 2) {
      this.reservar(alto + 20);
      this.espacio(alto);
      fotos.slice(i, i + 2).forEach((foto, k) => {
        const x = X + k * (ancho + separacion);
        this.recuadro(x, this.y, ancho, alto, 9, SUAVE);
        if (foto) this.encuadrar(foto, x, this.y, ancho, alto);
        else this.centrada('No se pudo mostrar; véala en la carpeta.', x, ancho, this.y + alto / 2, 8.5, false, GRIS);
        this.palabra(`Fotografía ${String(i + k + 1).padStart(2, '0')}`, x, this.y - 12, 8.5, false, GRIS);
      });
      this.espacio(20);
    }
  }

  /** Una foto apaisada llena el recuadro; una vertical se muestra entera, para no recortar la evidencia. */
  private encuadrar(foto: Foto, x: number, y: number, ancho: number, alto: number): void {
    const escala = foto.ancho >= foto.alto ? Math.max(ancho / foto.ancho, alto / foto.alto) : Math.min(ancho / foto.ancho, alto / foto.alto);
    const [w, h] = [foto.ancho * escala, foto.alto * escala];
    this.dibujar(`q ${this.contorno(x, y, ancho, alto, 9)} W n`);
    this.imagen(foto, x + (ancho - w) / 2, y + (alto - h) / 2, w, h);
    this.dibujar('Q');
  }

  private conformidad(firma: Foto | null | undefined, receptor: string): void {
    const alto = 118;
    this.seccion('Conformidad del receptor', alto);
    this.reservar(alto);
    this.espacio(alto);
    this.recuadro(X, this.y, ANCHO, alto, 6, null);
    if (firma) this.imagen(firma, X + 120, this.y + 52, ANCHO - 240, alto - 58);
    else this.centrada(firma === null ? 'No se pudo mostrar la firma; véala en la carpeta.' : 'Firma pendiente de recibir del celular.',
      X, ANCHO, this.y + 78, 9, false, GRIS);
    this.regla(X + 10, ANCHO - 20, this.y + 46);
    this.centrada(receptor, X, ANCHO, this.y + 27, 11, true);
    this.centrada('Firma de recepción', X, ANCHO, this.y + 12, 8.5, false, GRIS);
    this.espacio(4);
  }

  private registro(titulo: string, valor: string, tono?: Tono): void {
    const lineas = tono ? [valor] : this.cortar(valor, 9, false, ANCHO - 232).slice(0, 40);
    const alto = lineas.length * 12 + 12;
    this.reservar(alto);
    this.espacio(alto);
    this.palabra(titulo, X, this.y + alto - 15, 8.5, false, GRIS);
    if (tono) this.pildora(valor, tono, X + 230, this.y + 5, false);
    else {
      lineas.forEach((texto, i) => this.palabra(texto, X + 230, this.y + alto - 15 - i * 12, 9, false));
      this.regla(X, ANCHO);
    }
  }

  private seccion(titulo: string, alto: number): void {
    this.reservar(alto + 26);
    this.espacio(26);
    this.palabra(titulo, X, this.y + 6, 11, true);
  }

  private aviso(texto: string): void {
    this.espacio(34);
    this.recuadro(X, this.y, ANCHO, 34, 6, SUAVE);
    this.palabra(texto, X + 12, this.y + 13, 9, false, GRIS);
  }

  private pareja(...datos: Array<[string, string]>): void {
    const ancho = ANCHO / 2;
    const valores = datos.map(([, valor]) => this.cortar(valor, 11, true, ancho - 14));
    const alto = Math.max(...valores.map((l) => l.length)) * 14 + 24;
    this.espacio(alto);
    datos.forEach(([titulo], k) => {
      this.palabra(titulo, X + k * ancho, this.y + alto - 9, 8.5, false, GRIS);
      valores[k].forEach((texto, i) => this.palabra(texto, X + k * ancho, this.y + alto - 24 - i * 14, 11, true));
    });
  }

  private linea(texto: string, tamano: number, negrita: boolean, alto: number, color = TINTA): void {
    this.espacio(alto);
    this.palabra(texto, X, this.y + 3, tamano, negrita, color);
  }

  private pildora(texto: string, tono: Tono, x: number, y: number, aLaDerecha: boolean): void {
    const ancho = this.medir(texto, 8.5, true) + 14;
    const x0 = aLaDerecha ? x - ancho : x;
    this.recuadro(x0, y, ancho, 15, 7.5, TONOS[tono].fondo);
    this.palabra(texto, x0 + 7, y + 4.5, 8.5, true, TONOS[tono].texto);
  }

  private regla(x: number, ancho: number, y = this.y): void {
    this.dibujar(`${LINEA.join(' ')} RG 0.7 w ${x} ${y.toFixed(2)} m ${x + ancho} ${y.toFixed(2)} l S`);
  }

  /** Con fondo se rellena; sin fondo solo lleva borde. */
  private recuadro(x: number, y: number, ancho: number, alto: number, radio: number, fondo: Color | null): void {
    const forma = this.contorno(x, y, ancho, alto, radio);
    this.dibujar(fondo ? `${fondo.join(' ')} rg ${forma} f` : `${LINEA.join(' ')} RG 0.8 w ${forma} S`);
  }

  private contorno(x: number, y: number, w: number, h: number, r: number): string {
    const c = r * 0.4477;
    const p = (...v: number[]) => v.map((n) => n.toFixed(2)).join(' ');
    return `${p(x + r, y)} m ${p(x + w - r, y)} l ${p(x + w - c, y, x + w, y + c, x + w, y + r)} c ${p(x + w, y + h - r)} l `
      + `${p(x + w, y + h - c, x + w - c, y + h, x + w - r, y + h)} c ${p(x + r, y + h)} l ${p(x + c, y + h, x, y + h - c, x, y + h - r)} c `
      + `${p(x, y + r)} l ${p(x, y + c, x + c, y, x + r, y)} c h`;
  }

  private centrada(texto: string, x: number, ancho: number, y: number, tamano: number, negrita: boolean, color = TINTA): void {
    const [visible] = this.cortar(texto, tamano, negrita, ancho - 20);
    this.palabra(visible, x + (ancho - this.medir(visible, tamano, negrita)) / 2, y, tamano, negrita, color);
  }

  private palabra(texto: string, x: number, y: number, tamano: number, negrita: boolean, color = TINTA): void {
    this.dibujar(this.orden(this.limpiar(texto), x, y, tamano, negrita, `${color.join(' ')} rg`));
  }
}
