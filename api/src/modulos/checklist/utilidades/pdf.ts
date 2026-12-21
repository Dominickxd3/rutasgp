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

export class Pdf {
  private readonly paginas: string[][] = [[]];
  private y = ALTO - MARGEN;

  /** Pasa de página si no caben `alto` puntos; devuelve true si cambió. */
  reservar(alto: number): boolean {
    if (this.y - alto >= MARGEN + 12) return false;
    this.paginas.push([]);
    this.y = ALTO - MARGEN;
    return true;
  }
  espacio(alto: number): void { this.y -= alto; }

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

  /** Trazos con coordenadas de 0 a 1, dentro de un recuadro. */
  firma(trazos: number[][][], anchoCaja: number, altoCaja: number): void {
    this.reservar(altoCaja + 6);
    this.y -= altoCaja + 4;
    this.dibujar(`0.6 G 0.5 w ${n(MARGEN)} ${n(this.y)} ${n(anchoCaja)} ${n(altoCaja)} re S 0 G 1.3 w 1 J 1 j`);
    for (const trazo of trazos) {
      if (trazo.length < 2) continue;
      this.dibujar(`${trazo.map(([x, y], i) =>
        `${n(MARGEN + x * anchoCaja)} ${n(this.y + (1 - y) * altoCaja)} ${i === 0 ? 'm' : 'l'}`).join(' ')} S`);
    }
  }

  generar(pie: string): Buffer {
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
    this.paginas.forEach((ordenes, i) => {
      objeto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Contents ${6 + i * 2} 0 R `
        + '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>');
      const contenido = [...ordenes,
        this.orden(limpiar(`${pie} · Página ${i + 1} de ${this.paginas.length}`), MARGEN, PIE - 6, 7, false)].join('\n');
      objeto(`<< /Length ${Buffer.byteLength(contenido, 'latin1')} >>\nstream\n${contenido}\nendstream`);
    });
    const inicio = largo;
    agregar(`xref\n0 ${posiciones.length + 1}\n0000000000 65535 f \n`
      + posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
      + `trailer\n<< /Size ${posiciones.length + 1} /Root 1 0 R >>\nstartxref\n${inicio}\n%%EOF\n`);
    return Buffer.concat(partes);
  }

  private dibujar(orden: string): void { this.paginas[this.paginas.length - 1].push(orden); }
  private orden(texto: string, x: number, y: number, tamano: number, negrita: boolean): string {
    return `BT 0 g /F${negrita ? 2 : 1} ${tamano} Tf ${n(x)} ${n(y)} Td (${texto.replace(/[\\()]/g, '\\$&')}) Tj ET`;
  }
}
