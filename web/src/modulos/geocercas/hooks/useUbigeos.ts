import { useEffect, useState } from 'react';

import { request } from '../servicios/client-geofences.service';
import { nombrePropio, type Ubigeo } from '../utilidades/ubigeo';

let guardados: Promise<Ubigeo[]> | null = null;

/** El catálogo casi no cambia: se pide una vez por visita. Si falla, se reintenta la próxima vez. */
function cargar(): Promise<Ubigeo[]> {
  guardados ??= request<Ubigeo[]>('/client-geofences/ubigeos')
    .then((lista) => lista.map((item) => ({ departamento: nombrePropio(item.departamento),
      provincia: nombrePropio(item.provincia), distrito: nombrePropio(item.distrito) })))
    .catch((error: unknown) => { guardados = null; throw error; });
  return guardados;
}

/** Distritos del Perú (catálogo del ERP). `ready` también es true si no se pudo leer: la lista queda vacía. */
export function useUbigeos(): { lista: Ubigeo[]; ready: boolean } {
  const [state, setState] = useState<{ lista: Ubigeo[]; ready: boolean }>({ lista: [], ready: false });
  useEffect(() => {
    let vigente = true;
    cargar().catch(() => []).then((lista) => { if (vigente) setState({ lista, ready: true }); });
    return () => { vigente = false; };
  }, []);
  return state;
}
