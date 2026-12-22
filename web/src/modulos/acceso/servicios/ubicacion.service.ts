import { notify } from '../../../compartido/alertas/alerts.store';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';

export interface Punto { latitude: number; longitude: number; accuracy: number }
/** Por qué no hay punto (el servidor lo anota en la auditoría). */
export interface SinPunto { motivo: 'BLOQUEADA' | 'SIN_ACEPTAR' | 'NO_DISPONIBLE' | 'TIEMPO' }

const permiso = async (): Promise<PermissionStatus | null> => {
  try { return await navigator.permissions.query({ name: 'geolocation' }); } catch { return null; }
};

const leer = (options: PositionOptions) => new Promise<Punto | GeolocationPositionError>((resolve) => {
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }), resolve, options);
});

/** Punto actual, o por qué no se obtuvo. `preguntar` deja que el navegador pida permiso. */
export async function obtenerPunto({ preguntar, esperaMs }: { preguntar: boolean; esperaMs: number }): Promise<Punto | SinPunto> {
  if (!('geolocation' in navigator)) return { motivo: 'NO_DISPONIBLE' };
  const estado = (await permiso())?.state;
  if (estado === 'denied') return { motivo: 'BLOQUEADA' };
  if (!preguntar && estado !== 'granted') return { motivo: 'SIN_ACEPTAR' };
  let leido = await leer({ enableHighAccuracy: true, timeout: esperaMs, maximumAge: 60_000 });
  // Una computadora sin GPS suele fallar en alta precisión: se acepta el punto aproximado
  if ('code' in leido && leido.code !== 1) leido = await leer({ enableHighAccuracy: false, timeout: esperaMs, maximumAge: 600_000 });
  if (!('code' in leido)) return leido;
  if (leido.code === 1) return { motivo: (await permiso())?.state === 'denied' ? 'BLOQUEADA' : 'SIN_ACEPTAR' };
  return { motivo: leido.code === 3 ? 'TIEMPO' : 'NO_DISPONIBLE' };
}

const enviar = (cuerpo: Punto | SinPunto) => fetch(`${API_BASE_URL}/acceso/ubicacion`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
}).catch(() => undefined);

/** Envía desde dónde se ingresó, para la auditoría. Sin permiso o sin señal, la persona entra igual y queda anotado el motivo. */
export async function compartirUbicacion({ preguntar }: { preguntar: boolean }): Promise<void> {
  const resultado = await obtenerPunto({ preguntar, esperaMs: 20_000 });
  await enviar(resultado);
  if (!preguntar || !('motivo' in resultado)) return;
  const bloqueada = resultado.motivo === 'BLOQUEADA' || resultado.motivo === 'SIN_ACEPTAR';
  notify({
    tone: 'warning', icon: 'pi pi-map-marker', title: 'Tu ingreso quedó sin ubicación',
    text: bloqueada ? 'Pulsa el ícono junto a la dirección de la página, permite «Ubicación» y vuelve a cargarla.'
      : 'Activa la ubicación de tu equipo y vuelve a cargar la página.',
  });
}
