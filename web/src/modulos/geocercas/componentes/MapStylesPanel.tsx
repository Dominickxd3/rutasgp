import { useState } from 'react';

import {
  CATEGORY_ICON, CATEGORY_LABEL, DEFAULT_MAP_STYLES, type MapStyleCategory, type MapStyles,
} from '../configuracion/map-styles.config';
import { ColorSwatchPicker } from './ColorSwatchPicker';
import './estilos-mapa.scss';

interface Props {
  styles: MapStyles;
  /** El servidor tiene la tabla del script 030: los cambios valen para todos. */
  stored: boolean;
  error: string | null;
  counts: Record<MapStyleCategory, number>;
  onChange: (category: MapStyleCategory, color: string) => Promise<boolean>;
  onBack: () => void;
}

const MAIN: MapStyleCategory[] = ['principal', 'directo', 'tercero', 'sede'];
const OTHERS: MapStyleCategory[] = ['zona', 'sin_clasificar'];

/**
 * Estilos del mapa: color de cada categoría (marcador, borde y relleno de la geocerca).
 * Se guarda en el servidor para todos los usuarios; las ubicaciones con color propio no cambian.
 */
export function MapStylesPanel({ styles, stored, error, counts, onChange, onBack }: Props) {
  const [editing, setEditing] = useState<MapStyleCategory | null>(null);
  const [saving, setSaving] = useState<MapStyleCategory | null>(null);

  const change = async (category: MapStyleCategory, color: string) => {
    setSaving(category);
    await onChange(category, color);
    setSaving(null);
  };

  const item = (category: MapStyleCategory) => {
    const open = editing === category;
    const isDefault = styles[category].toUpperCase() === DEFAULT_MAP_STYLES[category].toUpperCase();
    return (
      <li key={category} className={open ? 'is-open' : undefined}>
        <div className="estilos-mapa__row">
          <span className="estilos-mapa__swatch" style={{ background: styles[category] }} aria-hidden="true">
            <i className={CATEGORY_ICON[category]} />
          </span>
          <span className="estilos-mapa__name">
            <strong>{CATEGORY_LABEL[category]}</strong>
            <small>{counts[category]} {counts[category] === 1 ? 'ubicación activa' : 'ubicaciones activas'}</small>
          </span>
          <code>{styles[category].toUpperCase()}</code>
          <button type="button" className="ubicaciones__icon-button" aria-expanded={open}
            aria-label={`Cambiar el color de ${CATEGORY_LABEL[category]}`} title="Cambiar color"
            onClick={() => setEditing(open ? null : category)}>
            <i className={open ? 'pi pi-times' : 'pi pi-pencil'} aria-hidden="true" />
          </button>
        </div>
        {open && (
          <div className="estilos-mapa__editor">
            <ColorSwatchPicker value={styles[category]} disabled={saving !== null}
              onChange={(color) => void change(category, color)} />
            <div className="estilos-mapa__editor-foot">
              <button type="button" className="ubicaciones__link" disabled={isDefault || saving !== null}
                onClick={() => void change(category, DEFAULT_MAP_STYLES[category])}>
                Restablecer predeterminado ({DEFAULT_MAP_STYLES[category]})
              </button>
              {saving === category && <small role="status">Guardando…</small>}
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="ubicacion-ficha estilos-mapa" aria-labelledby="estilos-titulo">
      <button type="button" className="ubicacion-ficha__back" onClick={onBack}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> Todas las ubicaciones
      </button>
      <header className="estilos-mapa__head">
        <h2 id="estilos-titulo">Estilos del mapa</h2>
        <p>
          Cada categoría usa un color para el marcador, el borde y el relleno de sus geocercas.
          Las ubicaciones con color propio lo conservan.
        </p>
      </header>

      {!stored && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-info-circle" aria-hidden="true" />
          Se usan los colores predeterminados. Para cambiarlos y que valgan para todos hay que aplicar el script 030 en la base de datos.
        </p>
      )}
      {error && <p className="ubicaciones__error" role="alert">{error}</p>}

      <h3 className="estilos-mapa__group">Categorías</h3>
      <ul className="estilos-mapa__list">{MAIN.map(item)}</ul>
      <h3 className="estilos-mapa__group">Otras</h3>
      <ul className="estilos-mapa__list">{OTHERS.map(item)}</ul>

      <p className="ubicacion-ficha__muted">
        La clasificación de los clientes vinculados viene del ERP (tipo de cliente: Principal, Directo o Tercero).
        Los clientes sin vínculo se clasifican a mano al editarlos.
      </p>
    </section>
  );
}
