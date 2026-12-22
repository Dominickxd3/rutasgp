import { useCallback, useEffect, useMemo, useState } from 'react';

import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { DEFAULT_MAP_STYLES, type MapStyleCategory, type MapStyles } from '../configuracion/map-styles.config';
import { fetchMapStyles, saveMapStyle } from '../servicios/map-styles.service';
import { isHexColor } from '../utilidades/location-category';

/**
 * Estilos del mapa: color de cada categoría, compartido por todos los usuarios.
 * Mientras carga (o sin servidor) valen los predeterminados. Cambiar un color solo
 * actualiza el estilo de las figuras: el mapa de Google no se vuelve a crear.
 */
export function useMapStyles() {
  const [styles, setStyles] = useState<MapStyles>(DEFAULT_MAP_STYLES);
  const [stored, setStored] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  useCambios(['estilos'], () => setReloadToken((value) => value + 1));

  useEffect(() => {
    let cancelled = false;
    fetchMapStyles()
      .then((result) => { if (!cancelled) { setStyles({ ...DEFAULT_MAP_STYLES, ...result.styles }); setStored(result.stored); } })
      .catch(() => { /* sin servidor: quedan los predeterminados */ });
    return () => { cancelled = true; };
  }, [reloadToken]);

  /** Aplica el color al instante y lo guarda para todos; si falla, vuelve al anterior. */
  const setColor = useCallback(async (category: MapStyleCategory, color: string): Promise<boolean> => {
    if (!isHexColor(color)) return false;
    const next = color.toUpperCase();
    let previous = '';
    setStyles((current) => { previous = current[category]; return { ...current, [category]: next }; });
    setError(null);
    try {
      const result = await saveMapStyle(category, next);
      setStyles({ ...DEFAULT_MAP_STYLES, ...result.styles });
      setStored(result.stored);
      return true;
    } catch (err) {
      setStyles((current) => ({ ...current, [category]: previous || current[category] }));
      setError(err instanceof Error ? err.message : 'No se pudo guardar el color.');
      return false;
    }
  }, []);

  return useMemo(() => ({ styles, stored, error, setColor }), [styles, stored, error, setColor]);
}
