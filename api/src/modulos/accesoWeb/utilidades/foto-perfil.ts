/** La web la manda recortada a 320 px, muy por debajo de estos topes. */
const MAX_BYTES = 512 * 1024;
const MAX_LADO = 1024;

const esMedida = (m: number) => m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m);
/** Datos que no son imagen: comentarios y anexos (lugar de la foto, miniaturas, texto escondido). */
const esAnexo = (m: number) => (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe;

/**
 * Recorre el JPEG parte por parte y lo rearma solo con lo necesario para mostrarlo.
 * null si no es un JPEG completo, es muy grande o lleva algo después del final.
 */
export function limpiarJpeg(value: unknown): Buffer | null {
  if (!Buffer.isBuffer(value) || value.length < 4 || value.length > MAX_BYTES || value[0] !== 0xff || value[1] !== 0xd8) return null;
  const partes = [value.subarray(0, 2)];
  let conMedida = false;
  let conImagen = false;
  let i = 2;
  while (i + 1 < value.length) {
    if (value[i] !== 0xff) return null;
    const marca = value[i + 1];
    if (marca === 0xd9) {
      if (!conImagen || i + 2 !== value.length) return null;
      partes.push(value.subarray(i));
      return Buffer.concat(partes);
    }
    // Solo se admiten partes con tamaño declarado (0xC0 a 0xFE, sin reinicios ni otro inicio)
    if (marca < 0xc0 || marca === 0xff || (marca >= 0xd0 && marca <= 0xd8) || i + 4 > value.length) return null;
    const largo = value.readUInt16BE(i + 2);
    let fin = i + 2 + largo;
    if (largo < 2 || fin > value.length) return null;
    if (esMedida(marca)) {
      if (largo < 8) return null;
      const alto = value.readUInt16BE(i + 5);
      const ancho = value.readUInt16BE(i + 7);
      if (!alto || !ancho || alto > MAX_LADO || ancho > MAX_LADO) return null;
      conMedida = true;
    }
    if (marca === 0xda) {
      if (!conMedida) return null;
      // Imagen comprimida: termina en la siguiente marca que no sea relleno (00) ni reinicio (D0 a D7)
      while (fin + 1 < value.length && !(value[fin] === 0xff && value[fin + 1] !== 0 && !(value[fin + 1] >= 0xd0 && value[fin + 1] <= 0xd7))) fin += 1;
      conImagen = true;
    }
    if (!esAnexo(marca)) partes.push(value.subarray(i, fin));
    i = fin;
  }
  return null;
}
