import { useEffect, useState } from 'react';

interface Props {
  url: string;
  alt: string;
  /** Miniatura: aviso corto y carga al acercarse. En grande se explica el motivo. */
  small?: boolean;
}

/** Foto del checklist; si no se puede leer, un aviso en lugar de la imagen rota. */
export function ChecklistPhoto({ url, alt, small = false }: Props) {
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => { setFailed(false); setReason(null); }, [url]);

  // La imagen no dice por qué falló: se le pregunta al servidor
  useEffect(() => {
    if (!failed || small) return undefined;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then((response) => (response.ok ? null : response.json()))
      .then((body: { message?: unknown } | null) => { if (typeof body?.message === 'string') setReason(body.message); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [failed, small, url]);

  if (!failed) return <img src={url} alt={alt} loading={small ? 'lazy' : undefined} onError={() => setFailed(true)} />;
  return (
    <span className="checklist__no-photo" role="img" aria-label={`${alt}: no disponible`}>
      <i className="pi pi-image" aria-hidden="true" />
      {small ? 'No disponible' : reason ?? 'No se pudo cargar la fotografía.'}
    </span>
  );
}
