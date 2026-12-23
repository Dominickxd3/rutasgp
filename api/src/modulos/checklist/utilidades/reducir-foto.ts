/** Lado mayor de la foto guardada: alcanza para leer una tarjeta o un tablero al ampliarla. */
export const LADO_MAXIMO = 1280;
const CALIDAD = 68;

let cargado: Promise<typeof import('sharp') | null> | null = null;

/** Trae código nativo: si el servidor no deja cargarlo, las fotos se guardan como llegan. */
function cargarSharp() {
  cargado ??= import('sharp').then((modulo) => {
    // Una foto a la vez por núcleo: este servidor también recibe las posiciones GPS
    modulo.default.concurrency(1);
    return modulo;
  }).catch(() => null);
  return cargado;
}

/**
 * La misma foto en menos espacio: hasta 1280 px, derecha y con su fecha original (EXIF).
 * Nunca se pierde una evidencia: si no se puede reducir, o no ahorra, devuelve la recibida.
 */
export async function reducirFoto(original: Buffer): Promise<Buffer> {
  const sharp = await cargarSharp();
  if (!sharp) return original;
  try {
    const reducida = await sharp.default(original, { failOn: 'error' })
      .rotate()
      .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: 'inside', withoutEnlargement: true })
      .keepExif()
      .jpeg({ quality: CALIDAD, mozjpeg: true })
      .toBuffer();
    return reducida.length < original.length ? reducida : original;
  } catch {
    return original;
  }
}
