import { contar } from '../../../compartido/mapas/consumo';
import { motivoDelRechazo, rechazoDelMapa } from '../utilidades/rechazo-google';

const ESPERA_MS = 15_000;
/** Google avisa que rechaza la clave un instante después de dibujar el mapa. */
const GRACIA_MS = 1_500;
type VentanaMapa = Window & { gm_authFailure?: () => void; listoParaProbar?: () => void; google?: typeof google };

/** Pide solo identificadores: es la consulta que Google no cobra. */
async function probarBusqueda(clave: string): Promise<void> {
  const respuesta = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': clave, 'X-Goog-FieldMask': 'places.id' },
    body: JSON.stringify({ textQuery: 'Plaza de Armas de Lima', pageSize: 1 }), signal: AbortSignal.timeout(ESPERA_MS),
  }).catch(() => { throw new Error('No se pudo consultar a Google. Revisa tu conexión e intenta de nuevo.'); });
  if (!respuesta.ok) throw new Error(motivoDelRechazo(respuesta.status, await respuesta.text().catch(() => ''), window.location.origin));
}

/** Abre un mapa invisible en un marco aparte: la página ya puede tener Google cargado con la clave anterior, y no admite dos. */
async function probarMapa(clave: string): Promise<void> {
  const marco = document.createElement('iframe');
  marco.style.cssText = 'position:fixed;top:0;left:0;width:240px;height:240px;border:0;opacity:0;pointer-events:none;z-index:-1';
  marco.setAttribute('aria-hidden', 'true');
  marco.tabIndex = -1;
  document.body.append(marco);
  try {
    // Al abrirlo desde aquí, el marco toma la dirección de la web, que es la que Google comprueba
    const hoja = marco.contentDocument!;
    hoja.open();
    hoja.write('<!DOCTYPE html><body style="margin:0"><div id="mapa" style="width:240px;height:240px"></div>');
    hoja.close();
    const ventana = marco.contentWindow as VentanaMapa;
    await new Promise<void>((listo, falla) => {
      const reloj = window.setTimeout(() => falla(new Error('Google no respondió a tiempo. Intenta de nuevo.')), ESPERA_MS);
      const terminar = (error?: Error) => { window.clearTimeout(reloj); if (error) falla(error); else listo(); };
      ventana.gm_authFailure = () => terminar(new Error(rechazoDelMapa(window.location.origin)));
      ventana.listoParaProbar = () => {
        contar('MAPA');
        const mapa = new ventana.google!.maps.Map(hoja.getElementById('mapa')!, { center: { lat: -12.0464, lng: -77.0428 }, zoom: 12 });
        mapa.addListener('tilesloaded', () => window.setTimeout(terminar, GRACIA_MS));
      };
      const guion = hoja.createElement('script');
      guion.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: clave, v: 'weekly', loading: 'async', callback: 'listoParaProbar' })}`;
      guion.onerror = () => terminar(new Error('No se pudo descargar Google Maps. Revisa tu conexión e intenta de nuevo.'));
      hoja.head.append(guion);
    });
  } finally {
    marco.remove();
  }
}

/** Termina bien solo si Google acepta la clave para buscar lugares y para mostrar el mapa. */
export async function probarClave(clave: string): Promise<void> {
  await probarBusqueda(clave);
  await probarMapa(clave);
}
