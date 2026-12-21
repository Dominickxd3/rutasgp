import { useEffect, useId, useState } from 'react';

import { STYLE_PALETTE } from '../configuracion/map-styles.config';
import { isHexColor } from '../utilidades/location-category';
import './estilos-mapa.scss';

interface Props {
  value: string;
  disabled?: boolean;
  onChange: (color: string) => void;
}

/** Paleta de colores más un campo HEX (#RRGGBB). Solo avisa colores válidos. */
export function ColorSwatchPicker({ value, disabled = false, onChange }: Props) {
  const id = useId();
  const [text, setText] = useState(value.toUpperCase());
  useEffect(() => { setText(value.toUpperCase()); }, [value]);
  const current = value.toUpperCase();
  const invalid = text.length > 0 && !isHexColor(text);

  const commit = (raw: string) => {
    const next = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (isHexColor(next) && next.toUpperCase() !== current) onChange(next.toUpperCase());
  };

  return (
    <div className="color-picker">
      <div className="color-picker__palette" role="radiogroup" aria-label="Paleta de colores">
        {STYLE_PALETTE.map((color) => (
          <button key={color} type="button" role="radio" aria-checked={current === color} aria-label={color}
            title={color} disabled={disabled} className={current === color ? 'is-active' : undefined}
            style={{ background: color }} onClick={() => onChange(color)}>
            {current === color && <i className="pi pi-check" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <label className="color-picker__hex" htmlFor={`${id}-hex`}>
        <span>Color HEX</span>
        <span className="color-picker__hex-input">
          <i style={{ background: isHexColor(text) ? text : current }} aria-hidden="true" />
          <input id={`${id}-hex`} value={text} maxLength={7} disabled={disabled} spellCheck={false}
            aria-invalid={invalid} placeholder="#2563EB"
            onChange={(event) => {
              setText(event.target.value.toUpperCase());
              if (event.target.value.trim().length >= 6) commit(event.target.value);
            }}
            onBlur={() => { commit(text); setText(current); }}
            onKeyDown={(event) => { if (event.key === 'Enter') commit(text); }} />
        </span>
        {invalid && <small role="alert">Usa el formato #RRGGBB.</small>}
      </label>
    </div>
  );
}
