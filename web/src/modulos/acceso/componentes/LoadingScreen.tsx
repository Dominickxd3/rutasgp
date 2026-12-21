import { useEffect, useState } from 'react';

import './loading-screen.scss';

const FADE_MS = 300;

/** Pantalla de carga con el logo: cubre la web hasta que hay algo que mostrar y se desvanece. */
export function LoadingScreen({ visible, name = '' }: { visible: boolean; name?: string }) {
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) { setMounted(true); return undefined; }
    const timer = window.setTimeout(() => setMounted(false), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible && !mounted) return null;
  return (
    <div role="status" className={`loading-screen ${visible ? '' : 'is-leaving'}`}>
      <img src="/logo_gp_icono.png" alt="Grupo Pecuario" width={80} height={80} className="loading-screen__logo" />
      <p className="loading-screen__title">Distribución de rutas</p>
      <p className="loading-screen__text">{name ? `Hola, ${name}. ` : ''}Preparando tu espacio…</p>
      <div className="loading-screen__track"><span /></div>
    </div>
  );
}
