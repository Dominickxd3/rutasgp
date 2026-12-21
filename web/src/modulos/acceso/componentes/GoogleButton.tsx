import { useEffect, useRef, useState } from 'react';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client?hl=es';
/** Google no dibuja su botón más ancho que esto. */
const MAX_WIDTH = 400;

interface GoogleIdentityApi {
  initialize(config: { client_id: string; callback: (response: { credential?: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
}
const googleApi = () => (window as unknown as { google?: { accounts?: { id?: GoogleIdentityApi } } }).google?.accounts?.id;

let loading: Promise<GoogleIdentityApi> | null = null;
function loadGoogle(): Promise<GoogleIdentityApi> {
  loading ??= new Promise<GoogleIdentityApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const api = googleApi();
      if (api) resolve(api);
      else reject(new Error('Google no respondió'));
    };
    script.onerror = () => { loading = null; script.remove(); reject(new Error('Google no respondió')); };
    document.head.append(script);
  });
  return loading;
}

/** Botón oficial de Google; entrega el token con el que el servidor comprueba quién es. */
export function GoogleButton({ clientId, onToken }: { clientId: string; onToken: (idToken: string) => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(onToken);
  latest.current = onToken;

  useEffect(() => {
    let active = true;
    let observer: ResizeObserver | null = null;
    loadGoogle().then((api) => {
      const node = holder.current;
      if (!active || !node) return;
      api.initialize({ client_id: clientId, callback: ({ credential }) => { if (credential) latest.current(credential); } });
      // El ancho del botón es fijo: se vuelve a dibujar si cambia el espacio (p. ej. al girar el celular)
      let drawn = 0;
      observer = new ResizeObserver(() => {
        const width = Math.min(MAX_WIDTH, Math.floor(node.clientWidth));
        if (width === drawn || width === 0) return;
        drawn = width;
        node.replaceChildren();
        api.renderButton(node, {
          type: 'standard', theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with',
          logo_alignment: 'center', width,
        });
      });
      observer.observe(node);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; observer?.disconnect(); };
  }, [clientId]);

  if (failed) {
    return <p className="login-google__failed">El ingreso con Google no está disponible ahora. Usa tu usuario y contraseña.</p>;
  }
  return <div ref={holder} className="login-google" />;
}
