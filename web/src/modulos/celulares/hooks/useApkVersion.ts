import { useEffect, useState } from 'react';

export interface ApkVersion { code: number; name: string }

/** Versión publicada de RUTAS GP para descargar; null si no hay ninguna. */
export function useApkVersion(): ApkVersion | null {
  const [version, setVersion] = useState<ApkVersion | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/rutas-gp-updates/latest.json', { cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? response.json() as Promise<unknown> : null))
      .then((manifest) => {
        if (!manifest || typeof manifest !== 'object') return;
        const { versionCode, versionName } = manifest as Record<string, unknown>;
        if (!controller.signal.aborted && typeof versionCode === 'number'
            && Number.isSafeInteger(versionCode) && versionCode > 0 && versionCode <= 2_147_483_647) {
          setVersion({ code: versionCode, name: typeof versionName === 'string' ? versionName : String(versionCode) });
        }
      }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return version;
}
