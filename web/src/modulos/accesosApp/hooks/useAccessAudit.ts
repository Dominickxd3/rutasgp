import { useCallback, useEffect, useState } from 'react';

import { fetchAccessAudit, type AccessAudit } from '../servicios/access.service';

const message = (reason: unknown) => (reason instanceof Error ? reason.message : 'No se pudo leer la auditoría.');

/** Auditoría por páginas; `reload` vuelve a la más reciente. */
export function useAccessAudit() {
  const [audit, setAudit] = useState<AccessAudit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const reload = useCallback(async () => {
    try {
      setAudit(await fetchAccessAudit());
      setError(null);
    } catch (reason) {
      setError(message(reason));
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const loadMore = async () => {
    if (!audit?.nextBefore) return;
    setLoadingMore(true);
    try {
      const older = await fetchAccessAudit(audit.nextBefore);
      setAudit((current) => ({ ...older, events: [...(current?.events ?? []), ...older.events] }));
      setError(null);
    } catch (reason) {
      setError(message(reason));
    } finally {
      setLoadingMore(false);
    }
  };

  return { audit, error, loadingMore, reload, loadMore };
}
