import { useEffect, useRef, useState } from 'react';

import type { MapLayerId, MapLayerInfo, MapLayers } from '../utilidades/map-layers';
import './map-controls.scss';

interface Props {
  layers: MapLayers;
  available: MapLayerInfo[];
  visible: number;
  onToggle: (id: MapLayerId) => void;
  onReset: () => void;
}

const GROUPS: MapLayerInfo['group'][] = ['Ubicaciones', 'Monitoreo', 'Apariencia'];

/** Botón «Capas»: reemplaza la barra de casillas del mapa. Se agrupa en Ubicaciones, Monitoreo y Apariencia. */
export function MapLayersMenu({ layers, available, visible, onToggle, onReset }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);

  return (
    <div className="map-layers" ref={ref}>
      <button type="button" className="map-control-btn map-layers__toggle" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen((value) => !value)}>
        <i className="pi pi-clone" aria-hidden="true" /> Capas <i className="pi pi-chevron-down" aria-hidden="true" />
      </button>
      {open && (
        <div className="map-layers__panel" role="dialog" aria-label="Capas del mapa">
          <header>
            <strong>Capas del mapa</strong>
            <span>{visible} visibles</span>
          </header>
          {GROUPS.map((group) => {
            const items = available.filter((layer) => layer.group === group);
            if (!items.length) return null;
            return (
              <fieldset key={group}>
                <legend>{group}</legend>
                {items.map((layer) => (
                  <label key={layer.id} className="map-layers__item">
                    <i className={layer.icon} aria-hidden="true" />
                    <span>{layer.label}</span>
                    <input type="checkbox" checked={layers[layer.id]} onChange={() => onToggle(layer.id)} />
                  </label>
                ))}
              </fieldset>
            );
          })}
          <button type="button" className="map-layers__reset" onClick={onReset}>Restablecer capas de esta pantalla</button>
        </div>
      )}
    </div>
  );
}
