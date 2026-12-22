import { useState } from 'react';

import {
  CATEGORY_LABEL, CLASSIFICATION_LABEL, type CustomerClassification, type MapStyleCategory, type MapStyles,
} from '../configuracion/map-styles.config';
import { ColorSwatchPicker } from './ColorSwatchPicker';
import './estilos-mapa.scss';

interface Props {
  /** sede | cliente | zona. */
  kind: 'sede' | 'cliente' | 'zona';
  /** Cliente vinculado al ERP: su clasificación viene del ERP y no se edita aquí. */
  linked: boolean;
  erpClassification: CustomerClassification | null;
  classification: CustomerClassification | null;
  /** Color propio; null = automático. */
  color: string | null;
  styles: MapStyles;
  disabled: boolean;
  /** En una geocerca nueva el color es el de su categoría; se personaliza al editarla. */
  showColor: boolean;
  onChange: (change: { classification?: CustomerClassification | null; color?: string | null }) => void;
}

const CLASSES: CustomerClassification[] = ['principal', 'directo', 'tercero'];

/** Clasificación del cliente y color de la ubicación (automático por categoría o propio). */
export function LocationStyleFields({ kind, linked, erpClassification, classification, color, styles, disabled, showColor, onChange }: Props) {
  const [customOpen, setCustomOpen] = useState(color !== null);
  const effective = kind === 'cliente' ? (linked ? erpClassification : classification) : null;
  const category: MapStyleCategory = kind === 'sede' ? 'sede' : kind === 'zona' ? 'zona' : effective ?? 'sin_clasificar';
  const automatic = styles[category];
  const shown = color ?? automatic;
  const source = kind === 'cliente'
    ? (effective ? `Heredado de la clasificación del cliente (${CLASSIFICATION_LABEL[effective]})` : 'Cliente sin clasificar')
    : `Heredado de «${CATEGORY_LABEL[category]}»`;

  return (
    <>
      {kind === 'cliente' && (
        <fieldset className="ubicacion-editor__class" disabled={disabled}>
          <legend>Clasificación</legend>
          <div className="ubicacion-editor__class-options">
            {CLASSES.map((item) => (
              <label key={item} className={effective === item ? 'is-active' : undefined}>
                <input type="radio" name="clasificacion" value={item} checked={effective === item} disabled={linked}
                  onChange={() => onChange({ classification: item })} />
                <i style={{ background: styles[item] }} aria-hidden="true" />
                {CLASSIFICATION_LABEL[item]}
              </label>
            ))}
          </div>
          <small>
            {linked
              ? erpClassification
                ? 'Viene del ERP (tipo de cliente). Para cambiarla, se cambia en el ERP.'
                : 'En el ERP no figura como Principal, Directo ni Tercero: queda sin clasificar.'
              : 'Sin cliente del ERP: elige la clasificación a mano.'}
          </small>
        </fieldset>
      )}

      {showColor && <div className="ubicacion-editor__field">
        <span>Color en el mapa</span>
        <div className="ubicacion-editor__color-card">
          <i className="ubicacion-editor__color-swatch" style={{ background: shown }} aria-hidden="true" />
          <div>
            <strong>{color ? 'Color propio' : 'Color automático'}</strong>
            <small>{color ? `${color.toUpperCase()} · en lugar del de su categoría` : `${source} · ${automatic}`}</small>
          </div>
          {kind !== 'sede' && (color ? (
            <button type="button" className="ubicaciones__link" disabled={disabled}
              onClick={() => { onChange({ color: null }); setCustomOpen(false); }}>
              Restablecer
            </button>
          ) : (
            <button type="button" className="ubicaciones__link" disabled={disabled} aria-expanded={customOpen}
              onClick={() => setCustomOpen((open) => !open)}>
              Personalizar
            </button>
          ))}
        </div>
        {kind === 'sede' && <small>Las sedes usan el color de «Sede operativa»; se cambia en Estilos del mapa.</small>}
        {kind !== 'sede' && (customOpen || color) && (
          <ColorSwatchPicker value={shown} disabled={disabled} onChange={(next) => onChange({ color: next })} />
        )}
      </div>}
    </>
  );
}
