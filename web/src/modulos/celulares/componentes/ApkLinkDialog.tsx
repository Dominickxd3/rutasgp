import { useCallback, useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';

import { createApkLink, type ApkLink } from '../servicios/mobile-devices.service';

const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });

/** Enlace para entregar la aplicación: dura una hora y luego hay que crear otro. */
export function ApkLinkDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = useState<ApkLink | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [now, setNow] = useState(Date.now);

  const create = useCallback(async () => {
    setLink(null);
    setError('');
    setCopied('');
    try {
      setLink(await createApkLink());
      setNow(Date.now());
    } catch (reason) { setError((reason as Error).message); }
  }, []);
  useEffect(() => { void create(); }, [create]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const url = link ? window.location.origin + link.path : '';
  const minutes = link ? Math.ceil((Date.parse(link.expiresAt) - now) / 60_000) : 0;
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(done);
    } catch { setCopied('No se pudo copiar. Selecciona el texto y cópialo.'); }
  };

  return (
    <Dialog visible header="Enlace para descargar la app" onHide={onClose} draggable={false} style={{ width: 'min(460px, 94vw)' }} className="celular-dialog">
      {error && <p className="apk-link__error" role="alert">{error}</p>}
      {!link && !error && <p role="status">Creando el enlace…</p>}
      {link && (
        <div className="apk-link">
          <p>Envíalo a quien va a instalar RUTAS GP {link.versionName}. {minutes > 0
            ? <strong>Vence a las {clock.format(Date.parse(link.expiresAt))} ({minutes} min).</strong> : <strong>Ya venció: crea otro.</strong>}</p>
          <label htmlFor="apk-enlace">Enlace</label>
          <input id="apk-enlace" readOnly value={url} onFocus={(event) => event.target.select()} />
          <label htmlFor="apk-huella">Huella SHA-256 del archivo</label>
          <input id="apk-huella" readOnly value={link.sha256} onFocus={(event) => event.target.select()} />
          <p className="apk-link__copied" role="status">{copied}</p>
        </div>
      )}
      <div className="celular-dialog__foot">
        <button type="button" className="celulares__tool" onClick={() => void create()}>Crear otro</button>
        <button type="button" className="celulares__primary" disabled={!link || minutes <= 0} onClick={() => void copy(url, 'Enlace copiado')}>Copiar enlace</button>
      </div>
    </Dialog>
  );
}
