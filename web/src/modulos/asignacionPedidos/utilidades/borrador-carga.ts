import { DIAS_ADELANTE, hoyEnLima, moverDia } from './dispatch-format';

/** Lo marcado y todavía sin confirmar. Vive en el navegador hasta que el servidor lo guarda. */
export interface BorradorCarga { date: string; orders: number[]; truck: string }

const clave = (usuario: string) => 'rutas.carga-sin-confirmar:' + usuario;

/** Solo se recupera el mismo día en que se marcó: al día siguiente ya no sirve. */
export function leerTexto(texto: string | null, hoy = hoyEnLima()): BorradorCarga | null {
  try {
    const dato = JSON.parse(texto ?? 'null') as (BorradorCarga & { saved: string }) | null;
    if (!dato || dato.saved !== hoy || !/^\d{4}-\d{2}-\d{2}$/.test(dato.date) || dato.date > moverDia(hoy, DIAS_ADELANTE)) return null;
    const orders = Array.isArray(dato.orders) ? dato.orders.filter(Number.isInteger) : [];
    return orders.length ? { date: dato.date, orders, truck: String(dato.truck ?? '') } : null;
  } catch {
    return null;
  }
}

export function leerBorrador(usuario: string): BorradorCarga | null {
  try { return leerTexto(localStorage.getItem(clave(usuario))); } catch { return null; }
}

export function guardarBorrador(usuario: string, borrador: BorradorCarga): void {
  try {
    if (borrador.orders.length) localStorage.setItem(clave(usuario), JSON.stringify({ ...borrador, saved: hoyEnLima() }));
    else localStorage.removeItem(clave(usuario));
  } catch { /* sin almacenamiento */ }
}
