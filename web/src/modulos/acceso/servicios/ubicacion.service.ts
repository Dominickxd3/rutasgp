import { API_BASE_URL } from '../../flota/servicios/fleet.service';

export interface Punto { latitude: number; longitude: number; accuracy: number }
/** Por qué no hay punto (el servidor lo anota en la auditoría). */
export interface SinPunto { motivo: 'BLOQUEADA' | 'SIN_ACEPTAR' | 'NO_DISPONIBLE' | 'TIEMPO' }

export const permisoUbicacion = async (): Promise<PermissionStatus | null> => {
  try { return await navigator.permissions.query({ name: 'geolocation' }); } catch { return null; }
};

const leer = (options: PositionOptions) => new Promise<Punto | GeolocationPositionError>((resolve) => {
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }), resolve, options);
});

/** Punto actual, o por qué no se obtuvo. `preguntar` deja que el navegador pida permiso. */
export async function obtenerPunto({ preguntar, esperaMs }: { preguntar: boolean; esperaMs: number }): Promise<Punto | SinPunto> {
  if (!('geolocation' in navigator)) return { motivo: 'NO_DISPONIBLE' };
  const estado = (await permisoUbicacion())?.state;
  if (estado === 'denied') return { motivo: 'BLOQUEADA' };
  if (!preguntar && estado !== 'granted') return { motivo: 'SIN_ACEPTAR' };
  let leido = await leer({ enableHighAccuracy: true, timeout: esperaMs, maximumAge: 60_000 });
  // Una computadora sin GPS suele fallar en alta precisión: se acepta el punto aproximado
  if ('code' in leido && leido.code !== 1) leido = await leer({ enableHighAccuracy: false, timeout: esperaMs, maximumAge: 600_000 });
  if (!('code' in leido)) return leido;
  if (leido.code === 1) return { motivo: (await permisoUbicacion())?.state === 'denied' ? 'BLOQUEADA' : 'SIN_ACEPTAR' };
  return { motivo: leido.code === 3 ? 'TIEMPO' : 'NO_DISPONIBLE' };
}

/** Guarda el punto, o el motivo, en el ingreso que acaba de anotarse. */
export async function enviarUbicacion(cuerpo: Punto | SinPunto): Promise<void> {
  const enviar = async (): Promise<boolean> => {
    const response = await fetch(`${API_BASE_URL}/acceso/ubicacion`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    });
    return response.ok && ((await response.json()) as { saved?: boolean }).saved === true;
  };
  try {
    if (await enviar()) return;
    // Al volver con la sesión abierta, el servidor tarda unos segundos en anotar el ingreso
    await new Promise((resolve) => { window.setTimeout(resolve, 6_000); });
    await enviar();
  } catch { /* la auditoría no debe interrumpir a la persona */ }
}
