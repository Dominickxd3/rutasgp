import { Dropdown } from 'primereact/dropdown';

import type { Lugar } from '../tipos/geofence.types';
import { cambiarLugar, opcionesLugar, type Ubigeo } from '../utilidades/ubigeo';

const CAMPOS = [['departamento', 'Departamento'], ['provincia', 'Provincia'], ['distrito', 'Distrito']] as const;

interface Props {
  value: Lugar | null;
  /** Catálogo de distritos; vacío si el ERP no respondió (entonces se escribe a mano). */
  lista: Ubigeo[];
  disabled: boolean;
  /** La base todavía no tiene dónde guardarlos (script 041). */
  readOnly: boolean;
  onChange: (value: Lugar) => void;
}

/** Departamento, provincia y distrito: se llenan solos con la dirección y se pueden cambiar. */
export function LugarFields({ value, lista, disabled, readOnly, onChange }: Props) {
  const opciones = opcionesLugar(value, lista);
  return (
    <div className="geo-lugar">
      {CAMPOS.map(([campo, label]) => (
        <label key={campo} className="ubicacion-editor__field" htmlFor={`editor-${campo}`}>{label}
          {lista.length > 0 ? (
            <Dropdown inputId={`editor-${campo}`} value={value?.[campo] ?? null} options={opciones[campo]}
              filter={opciones[campo].length > 8} filterInputAutoFocus showClear={!readOnly && Boolean(value?.[campo])}
              placeholder="Elegir…" emptyMessage="Sin opciones" emptyFilterMessage="No se encontró"
              disabled={disabled || readOnly || opciones[campo].length === 0}
              onChange={(event) => onChange(cambiarLugar(value, campo, (event.value as string | undefined) ?? null))} />
          ) : (
            <input id={`editor-${campo}`} value={value?.[campo] ?? ''} maxLength={60} disabled={disabled || readOnly}
              onChange={(event) => onChange({ departamento: null, provincia: null, distrito: null, ...value, [campo]: event.target.value || null })} />
          )}
        </label>
      ))}
      <small role="note">{readOnly
        ? 'Se toman de la dirección. Para elegirlos a mano falta aplicar el script 041 en la base de datos.'
        : 'Se llenan solos al buscar la dirección. Si alguno no es correcto, elígelo de la lista.'}</small>
    </div>
  );
}
