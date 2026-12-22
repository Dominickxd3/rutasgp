import { API_BASE_URL } from '../../flota/servicios/fleet.service';

export interface Punto { latitude: number; longitude: number; accuracy: number }

const yaPermitida = async () => {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; }
};

/** Punto actual, o null si la persona no lo permite o no se obtiene a tiempo. `preguntar` deja que el navegador pida permiso. */
export async function obtenerPunto({ preguntar, esperaMs }: { preguntar: boolean; esperaMs: number }): Promise<Punto | null> {
  if (!('geolocation' in navigator) || (!preguntar && !(await yaPermitida()))) return null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
      () => resolve(null), { enableHighAccuracy: true, timeout: esperaMs, maximumAge: 60_000 });
  });
}

/** Envía desde dónde se ingresó, para la auditoría. Sin permiso o sin señal, la persona entra igual y queda sin ubicación. */
export async function compartirUbicacion({ preguntar }: { preguntar: boolean }): Promise<void> {
  const punto = await obtenerPunto({ preguntar, esperaMs: 20_000 });
  if (!punto) return;
  await fetch(`${API_BASE_URL}/acceso/ubicacion`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(punto),
  }).catch(() => undefined);
}
