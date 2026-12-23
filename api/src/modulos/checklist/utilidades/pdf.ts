/** PDF mínimo A4: texto Helvetica, tablas y trazos. Evita sumar una dependencia al servidor. */
const ANCHO = 595;
const ALTO = 842;
const MARGEN = 36;
const PIE = 34;
export const ANCHO_UTIL = ANCHO - MARGEN * 2;

// Anchos de Helvetica (milésimas) para los caracteres 32 a 126.
const ANCHOS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584,
];

export interface Celda {
  texto: string;
  ancho: number;
  negrita?: boolean;
  centrada?: boolean;
  /** Gris de fondo: 0 negro, 1 blanco. */
  fondo?: number;
}

export interface Firma { titulo: string; trazos: number[][][]; aviso: string; notas: string[] }
export interface FilaControl {
  numero: string;
  nombre: string;
  detalle: { texto: string; negrita?: boolean }[];
  /** SÍ, NO y N/A. */
  marcas: boolean[];
  falla: boolean;
  fotos: { foto: Foto | null; aviso: string }[];
}

function limpiar(texto: string): string {
  return texto.normalize('NFC').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/•/g, '·')
    .replace(/\s+/g, ' ').trim().replace(/[^\x20-\x7e\xa0-\xff]/gu, '?');
}
function medir(texto: string, tamano: number, negrita: boolean): number {
  let total = 0;
  for (const letra of texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) total += ANCHOS[letra.charCodeAt(0) - 32] ?? 600;
  return total * tamano / 1000 * (negrita ? 1.08 : 1);
}
function cortar(texto: string, tamano: number, negrita: boolean, maximo: number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (let palabra of limpiar(texto).split(' ')) {
    if (actual && medir(`${actual} ${palabra}`, tamano, negrita) > maximo) { lineas.push(actual); actual = ''; }
    while (palabra.length > 1 && medir(palabra, tamano, negrita) > maximo) {
      let n = palabra.length - 1;
      while (n > 1 && medir(palabra.slice(0, n), tamano, negrita) > maximo) n -= 1;
      lineas.push(palabra.slice(0, n));
      palabra = palabra.slice(n);
    }
    actual = actual ? `${actual} ${palabra}` : palabra;
  }
  return [...lineas, actual];
}
const n = (valor: number) => valor.toFixed(2);

export interface Foto { datos: Buffer; ancho: number; alto: number; canales: number }
/** Lee las medidas de un JPEG; null si está dañado o no es JPEG. */
export function leerJpeg(datos: Buffer): Foto | null {
  if (datos.length < 4 || datos.readUInt16BE(0) !== 0xffd8) return null;
  let i = 2;
  while (i + 9 < datos.length && datos[i] === 0xff) {
    const marca = datos[i + 1];
    if (marca === 0xff) { i += 1; continue; }
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
      const [alto, ancho, canales] = [datos.readUInt16BE(i + 5), datos.readUInt16BE(i + 7), datos[i + 9]];
      return alto > 0 && ancho > 0 && (canales === 1 || canales === 3) ? { datos, ancho, alto, canales } : null;
    }
    i += 2 + datos.readUInt16BE(i + 2);
  }
  return null;
}

export class Pdf {
  private readonly paginas: string[][] = [[]];
  private readonly fotos: Foto[] = [];
  protected y = ALTO - MARGEN;
  protected readonly medir = medir;
  protected readonly cortar = cortar;
  protected readonly limpiar = limpiar;

  /** Pasa de página si no caben `alto` puntos; devuelve true si cambió. */
  reservar(alto: number): boolean {
    if (this.y - alto >= MARGEN + 12) return false;
    this.paginas.push([]);
    this.y = ALTO - MARGEN;
    return true;
  }
  espacio(alto: number): void { this.y -= alto; }

  /** Recuadro de título con el logo a la izquierda. */
  titulo(empresa: string, titulo: string, logo: Foto | null): void {
    const alto = 46;
    this.y -= alto;
    this.dibujar(`0.6 G 0.5 w ${n(MARGEN)} ${n(this.y)} ${n(ANCHO_UTIL)} ${n(alto)} re S`);
    if (logo) this.imagen(logo, MARGEN + 6, this.y + 4, 56, alto - 8);
    const centrar = (texto: string, tamano: number, negrita: boolean, y: number) => this.dibujar(
      this.orden(limpiar(texto), MARGEN + (ANCHO_UTIL - medir(limpiar(texto), tamano, negrita)) / 2, this.y + y, tamano, negrita));
    centrar(empresa, 9, false, 29);
    centrar(titulo, 13, true, 12);
  }

  /** Un control con su respuesta y, al lado, sus fotos. Una foto ausente se indica; nunca se omite. */
  filaControl(c: FilaControl, anchos: number[], encabezado: () => void): void {
    const [numero, control, marca, fotos] = anchos;
    const nombre = cortar(c.nombre, 8.5, true, control - 8);
    const detalle = c.detalle.flatMap((d) => cortar(d.texto, 8, !!d.negrita, control - 8).map((texto) => ({ texto, negrita: !!d.negrita })));
    const visibles = detalle.slice(0, 45);
    const alto = Math.max(nombre.length * 11 + visibles.length * 10 + 8, c.fotos.length === 0 ? 0 : c.falla ? 150 : 92);
    if (this.reservar(alto)) encabezado();
    this.y -= alto;
    const arriba = this.y + alto;
    let x = MARGEN;
    const celda = (ancho: number, fondo?: number) => {
      if (fondo !== undefined) this.dibujar(`${fondo} g ${n(x)} ${n(this.y)} ${n(ancho)} ${n(alto)} re f`);
      this.dibujar(`0.6 G 0.5 w ${n(x)} ${n(this.y)} ${n(ancho)} ${n(alto)} re S`);
    };
    const centrado = (texto: string, ancho: number, y: number, tamano: number, negrita: boolean) => this.dibujar(
      this.orden(texto, x + (ancho - medir(texto, tamano, negrita)) / 2, y, tamano, negrita));
    celda(numero);
    centrado(c.numero, numero, arriba - 11, 8.5, true);
    x += numero;
    celda(control);
    nombre.forEach((linea, i) => this.dibujar(this.orden(linea, x + 4, arriba - 11 - i * 11, 8.5, true)));
    visibles.forEach((d, i) => this.dibujar(this.orden(d.texto, x + 4, arriba - 12 - nombre.length * 11 - i * 10, 8, d.negrita)));
    x += control;
    for (const marcada of c.marcas) {
      celda(marca, c.falla ? 0.9 : undefined);
      if (marcada) centrado('X', marca, this.y + alto / 2 - 4, 11, true);
      x += marca;
    }
    celda(fotos);
    const caja = (fotos - 4) / Math.max(1, c.fotos.length);
    x += 2;
    for (const f of c.fotos) {
      if (f.foto) this.imagen(f.foto, x + 2, this.y + 3, caja - 4, alto - 6);
      else {
        const lineas = cortar(f.aviso, 7.5, false, caja - 6);
        lineas.forEach((linea, i) => centrado(linea, caja, this.y + alto / 2 + (lineas.length / 2 - i - 1) * 9.5 + 2, 7.5, false));
      }
      x += caja;
    }
    // Una observación larguísima sigue debajo, sin perder nada.
    if (detalle.length > visibles.length) {
      this.fila([{ texto: detalle.slice(visibles.length).map((d) => d.texto).join(' '), ancho: ANCHO_UTIL }], 8, encabezado);
    }
  }

  protected imagen(foto: Foto, x: number, y: number, ancho: number, alto: number): void {
    let i = this.fotos.indexOf(foto);
    if (i < 0) i = this.fotos.push(foto) - 1;
    const escala = Math.min(ancho / foto.ancho, alto / foto.alto);
    const [w, h] = [foto.ancho * escala, foto.alto * escala];
    this.dibujar(`q ${n(w)} 0 0 ${n(h)} ${n(x + (ancho - w) / 2)} ${n(y + (alto - h) / 2)} cm /I${i} Do Q`);
  }

  texto(texto: string, tamano = 9, negrita = false): void {
    for (const linea of cortar(texto, tamano, negrita, ANCHO_UTIL)) {
      this.reservar(tamano * 1.4);
      this.y -= tamano * 1.4;
      this.dibujar(this.orden(linea, MARGEN, this.y + tamano * 0.35, tamano, negrita));
    }
  }

  /** Fila con bordes. `encabezado` se repite si la fila cae en una página nueva. */
  fila(celdas: Celda[], tamano = 8.5, encabezado?: () => void): void {
    const partes = celdas.map((c) => cortar(c.texto, tamano, !!c.negrita, c.ancho - 8));
    const interlinea = tamano * 1.25;
    const maximoLineas = Math.floor((ALTO - MARGEN * 2 - 90) / interlinea);
    const lineas = Math.min(maximoLineas, Math.max(...partes.map((p) => p.length)));
    const alto = lineas * interlinea + 4;
    if (this.reservar(alto)) encabezado?.();
    this.y -= alto;
    let x = MARGEN;
    celdas.forEach((c, i) => {
      if (c.fondo !== undefined) this.dibujar(`${c.fondo} g ${n(x)} ${n(this.y)} ${n(c.ancho)} ${n(alto)} re f`);
      this.dibujar(`0.6 G 0.5 w ${n(x)} ${n(this.y)} ${n(c.ancho)} ${n(alto)} re S`);
      partes[i].slice(0, lineas).forEach((linea, k) => {
        const izquierda = c.centrada ? x + (c.ancho - medir(linea, tamano, !!c.negrita)) / 2 : x + 4;
        this.dibujar(this.orden(linea, izquierda, this.y + alto - 2 - tamano * 0.85 - k * interlinea, tamano, !!c.negrita));
      });
      x += c.ancho;
    });
    // El resto de un texto larguísimo sigue en otra fila, sin perder nada.
    if (partes.some((p) => p.length > lineas)) {
      this.fila(celdas.map((c, i) => ({ ...c, texto: partes[i].slice(lineas).join(' ') })), tamano, encabezado);
    }
  }

  /** Recuadros de firma lado a lado, siempre en la misma página. Trazos con coordenadas de 0 a 1. */
  firmas(firmas: Firma[]): void {
    const separacion = 16;
    const ancho = (ANCHO_UTIL - separacion * (firmas.length - 1)) / firmas.length;
    const alto = 76;
    const notas = firmas.map((f) => f.notas.filter(Boolean).flatMap((nota) => cortar(nota, 8, false, ancho)));
    this.reservar(alto + 26 + Math.max(...notas.map((l) => l.length)) * 10);
    this.y -= alto + 18;
    firmas.forEach((f, k) => {
      const x0 = MARGEN + k * (ancho + separacion);
      this.dibujar(this.orden(limpiar(f.titulo), x0, this.y + alto + 5, 9.5, true));
      this.dibujar(`0.6 G 0.5 w ${n(x0)} ${n(this.y)} ${n(ancho)} ${n(alto)} re S`);
      const trazos = f.trazos.filter((trazo) => trazo.length > 1);
      if (trazos.length === 0) {
        this.dibujar(this.orden(limpiar(f.aviso), x0 + (ancho - medir(limpiar(f.aviso), 9, false)) / 2, this.y + alto / 2 - 3, 9, false));
      }
      for (const trazo of trazos) {
        this.dibujar(`0 G 1.3 w 1 J 1 j ${trazo.map(([x, y], i) =>
          `${n(x0 + x * ancho)} ${n(this.y + (1 - y) * alto)} ${i === 0 ? 'm' : 'l'}`).join(' ')} S`);
      }
      notas[k].forEach((linea, i) => this.dibujar(this.orden(linea, x0, this.y - 10 - i * 10, 8, false)));
    });
    this.y -= Math.max(...notas.map((l) => l.length)) * 10 + 4;
  }

  /** Con `centrado`, el pie va al centro bajo una línea y solo numera si hay varias hojas. */
  generar(pie: string, centrado = false): Buffer {
    const partes: Buffer[] = [];
    const posiciones: number[] = [];
    let largo = 0;
    const agregar = (texto: string) => { const b = Buffer.from(texto, 'latin1'); partes.push(b); largo += b.length; };
    const objeto = (cuerpo: string) => { posiciones.push(largo); agregar(`${posiciones.length} 0 obj\n${cuerpo}\nendobj\n`); };
    agregar('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    objeto('<< /Type /Catalog /Pages 2 0 R >>');
    objeto(`<< /Type /Pages /Count ${this.paginas.length} /Kids [${this.paginas.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`);
    for (const fuente of ['Helvetica', 'Helvetica-Bold']) {
      objeto(`<< /Type /Font /Subtype /Type1 /BaseFont /${fuente} /Encoding /WinAnsiEncoding >>`);
    }
    const primeraFoto = 5 + this.paginas.length * 2;
    const recursos = this.fotos.map((_, i) => `/I${i} ${primeraFoto + i} 0 R`).join(' ');
    this.paginas.forEach((ordenes, i) => {
      objeto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Contents ${6 + i * 2} 0 R `
        + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${recursos} >> >> >>`);
      const texto = limpiar(centrado && this.paginas.length === 1 ? pie : `${pie} · Página ${i + 1} de ${this.paginas.length}`);
      const contenido = [...ordenes, ...(centrado
        ? [`0.88 G 0.7 w ${MARGEN} ${PIE + 10} m ${ANCHO - MARGEN} ${PIE + 10} l S`,
          this.orden(texto, (ANCHO - medir(texto, 8, false)) / 2, PIE - 6, 8, false, '0.42 g')]
        : [this.orden(texto, MARGEN, PIE - 6, 7, false)])].join('\n');
      objeto(`<< /Length ${Buffer.byteLength(contenido, 'latin1')} >>\nstream\n${contenido}\nendstream`);
    });
    for (const foto of this.fotos) {
      posiciones.push(largo);
      agregar(`${posiciones.length} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${foto.ancho} /Height ${foto.alto} `
        + `/ColorSpace /Device${foto.canales === 1 ? 'Gray' : 'RGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${foto.datos.length} >>\nstream\n`);
      partes.push(foto.datos);
      largo += foto.datos.length;
      agregar('\nendstream\nendobj\n');
    }
    const inicio = largo;
    agregar(`xref\n0 ${posiciones.length + 1}\n0000000000 65535 f \n`
      + posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
      + `trailer\n<< /Size ${posiciones.length + 1} /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF\n`);
    return Buffer.concat(partes);
  }

  protected dibujar(orden: string): void { this.paginas[this.paginas.length - 1].push(orden); }
  protected orden(texto: string, x: number, y: number, tamano: number, negrita: boolean, color = '0 g'): string {
    return `BT ${color} /F${negrita ? 2 : 1} ${tamano} Tf ${n(x)} ${n(y)} Td (${texto.replace(/[\\()]/g, '\\$&')}) Tj ET`;
  }
}
