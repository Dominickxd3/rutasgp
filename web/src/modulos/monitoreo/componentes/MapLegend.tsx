import { useState, type ReactNode } from 'react';

import './map-controls.scss';

interface Props {
  /** Título del bloque principal (p. ej. «Ubicaciones»). */
  title: string;
  children: ReactNode;
}

/** Única leyenda del mapa, compacta y plegable (abajo a la izquierda). */
export function MapLegend({ title, children }: Props) {
  // En celular empieza plegada para dejar ver el mapa
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  return (
    <section className={`map-legend-box${collapsed ? ' is-collapsed' : ''}`} aria-label={`Leyenda: ${title}`}>
      <button type="button" className="map-legend-box__head" aria-expanded={!collapsed} onClick={() => setCollapsed((v) => !v)}>
        <strong>{title}</strong>
        <i className={collapsed ? 'pi pi-chevron-up' : 'pi pi-chevron-down'} aria-hidden="true" />
      </button>
      {!collapsed && <div className="map-legend-box__body">{children}</div>}
    </section>
  );
}

/** Fila simple de la leyenda (muestra de color o ícono + texto). */
export function LegendRow({ swatch, label }: { swatch: ReactNode; label: string }) {
  return <div className="map-legend-box__row">{swatch}<span>{label}</span></div>;
}
