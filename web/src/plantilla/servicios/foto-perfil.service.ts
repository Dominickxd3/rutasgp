import { API_BASE_URL } from '../../modulos/flota/servicios/fleet.service';

const URL_FOTO = `${API_BASE_URL}/acceso/foto`;
const LADO = 320;

/** Foto guardada en el servidor, o null si no tiene. */
export async function loadPhoto(): Promise<Blob | null> {
  const response = await fetch(URL_FOTO, { cache: 'no-store' });
  if (response.status === 204) return null;
  if (!response.ok) throw new Error('No se pudo leer la foto de perfil.');
  return response.blob();
}

/** Con null la quita. */
export async function savePhoto(photo: Blob | null): Promise<void> {
  const response = await fetch(URL_FOTO, photo
    ? { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo }
    : { method: 'DELETE' });
  if (response.ok) return;
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  throw new Error(body?.message ?? 'No se pudo guardar la foto.');
}

/** Recorta al centro y reduce. Al rehacer la imagen se pierden sus datos ocultos, como el lugar donde se tomó. */
export async function preparePhoto(source: Blob): Promise<Blob> {
  // Por el contenido y no por el nombre: cualquier archivo puede llamarse .jpg
  const [a, b, c] = new Uint8Array(await source.slice(0, 3).arrayBuffer());
  if (a !== 0xff || b !== 0xd8 || c !== 0xff) throw new Error('El archivo no es una foto JPG.');
  const image = await createImageBitmap(source);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = LADO;
  canvas.height = LADO;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('El navegador no pudo preparar la imagen.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, LADO, LADO);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, LADO, LADO);
  image.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('El navegador no pudo preparar la imagen.'))), 'image/jpeg', 0.85);
  });
}
