export type EstadoConexion = 'normal' | 'comprobando' | 'perdida';

const REVISAR_CADA_MS = 15_000;
const CONFIRMAR_MS = 3_000;

interface Opciones {
  /** ¿Responde el servidor? */
  probar: () => Promise<boolean>;
  esperar?: (ms: number) => { fin: Promise<void>; saltar: () => void };
}

function reloj(ms: number) {
  let saltar = () => {};
  const fin = new Promise<void>((resolve) => {
    const id = setTimeout(resolve, ms);
    saltar = () => { clearTimeout(id); resolve(); };
  });
  return { fin, saltar };
}

/**
 * Vigila la conexión. Una consulta fallida solo despierta la sospecha: se da por perdida si el
 * servidor no responde dos veces seguidas, y desde ahí se revisa cada 15 s hasta que vuelva.
 */
export function crearVigia({ probar, esperar = reloj }: Opciones) {
  let estado: EstadoConexion = 'normal';
  let saltar = () => {};
  const oyentes = new Set<() => void>();
  const cambiar = (nuevo: EstadoConexion) => {
    if (estado === nuevo) return;
    estado = nuevo;
    oyentes.forEach((avisar) => avisar());
  };
  const pausa = async (ms: number) => {
    const turno = esperar(ms);
    saltar = turno.saltar;
    await turno.fin;
  };
  return {
    estado: () => estado,
    escuchar(avisar: () => void) { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; },
    /** Revisar ya, sin esperar el turno. */
    revisar: () => saltar(),
    async sospechar(): Promise<void> {
      if (estado !== 'normal') return;
      cambiar('comprobando');
      if (!await probar()) {
        await pausa(CONFIRMAR_MS);
        while (!await probar()) {
          cambiar('perdida');
          await pausa(REVISAR_CADA_MS);
        }
      }
      cambiar('normal');
    },
  };
}

async function responde(): Promise<boolean> {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 8_000);
  try {
    const respuesta = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? '/api'}/health`, { cache: 'no-store', signal: control.signal });
    return respuesta.ok && (respuesta.headers.get('content-type') ?? '').includes('json');
  } catch {
    return false;
  } finally {
    clearTimeout(limite);
  }
}

export const vigia = crearVigia({ probar: responde });

/** Respuestas del proxy cuando el servidor está detenido o reiniciando. */
export const sinServidor = (codigo: number): boolean => codigo === 502 || codigo === 503 || codigo === 504;
