import { useEffect, useRef, useState } from 'react';
import { AutoComplete } from 'primereact/autocomplete';

import { MAX_GEOFENCE_RADIUS, MIN_GEOFENCE_RADIUS } from '../../../utilidades/geo';
import { GEOFENCE_COLORS } from '../configuracion/geofence.config';
import { searchErpCustomers, type ErpCustomer } from '../servicios/client-geofences.service';
import type { GeofenceAppearance, GeofenceShape } from '../tipos/geofence.types';
import type { LocationRow } from '../tipos/location.types';
import { findOverlaps } from '../utilidades/geofence-overlap';

type Tool = 'box' | 'circle' | 'polygon';

interface Props {
  /** null = nueva ubicación. */
  row: LocationRow | null;
  rows: LocationRow[];
  placing: GeofenceShape | null;
  /** Las zonas operativas solo se guardan en el servidor con el script 029. */
  zonesOnServer: boolean;
  syncText: string;
  onStart: (shape: GeofenceShape, appearance: GeofenceAppearance, asBox: boolean) => void;
  onCancelPlacement: () => void;
  onSave: (appearance: GeofenceAppearance) => void;
  onRadiusChange: (radius: number) => void;
  onBack: () => void;
}

/** Alta y edición: datos de la ubicación y forma (caja, círculo o dibujo libre) sobre el mapa. */
export function LocationEditor({
  row, rows, placing, zonesOnServer, syncText, onStart, onCancelPlacement, onSave, onRadiusChange, onBack,
}: Props) {
  const [value, setValue] = useState<GeofenceAppearance>(() => ({
    name: row?.name ?? '', purpose: row?.kind === 'zona' ? 'zona' : 'cliente',
    color: row?.color ?? GEOFENCE_COLORS.cliente, clienteId: row?.clienteId ?? null,
  }));
  const [suggestions, setSuggestions] = useState<ErpCustomer[]>([]);
  const [customerText, setCustomerText] = useState<string | ErpCustomer>(row?.clienteId ? row.subtitle : '');
  const [saved, setSaved] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const isClient = value.purpose === 'cliente';
  const valid = value.name.trim().length > 0;
  const overlaps = row ? findOverlaps(row, rows) : [];
  const update = (change: Partial<GeofenceAppearance>) => { setValue((current) => ({ ...current, ...change })); setSaved(false); };
  const start = (tool: Tool) => onStart(tool === 'polygon' ? 'polygon' : 'circle', { ...value, name: value.name.trim() }, tool === 'box');

  const search = (query: string) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    searchErpCustomers(query, controller.signal).then(setSuggestions)
      .catch(() => { if (!controller.signal.aborted) setSuggestions([]); });
  };

  return (
    <section className="ubicacion-ficha ubicacion-editor" aria-labelledby="editor-titulo">
      <button type="button" className="ubicacion-ficha__back" onClick={onBack} disabled={placing !== null}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> {row ? 'Volver a la ficha' : 'Ubicaciones'}
      </button>
      <h2 id="editor-titulo">{row ? 'Editar ubicación' : 'Nueva ubicación'}</h2>

      <fieldset className="ubicacion-editor__kind" disabled={placing !== null}>
        <legend>Tipo de ubicación</legend>
        <label><input type="radio" name="kind" checked={isClient}
          onChange={() => update({ purpose: 'cliente', color: GEOFENCE_COLORS.cliente })} /> Cliente
          <small>Lugar de entrega; se vincula con el ERP</small></label>
        <label><input type="radio" name="kind" checked={!isClient}
          onChange={() => update({ purpose: 'zona', color: GEOFENCE_COLORS.zona, clienteId: null })} /> Zona operativa
          <small>{zonesOnServer ? 'Cochera, zona de carga, taller…' : 'Se guarda solo en este navegador hasta aplicar el script 029'}</small></label>
      </fieldset>

      {isClient && (
        <label className="ubicacion-editor__field" htmlFor="editor-cliente">Cliente del ERP
          <AutoComplete inputId="editor-cliente" value={customerText} suggestions={suggestions} field="name" delay={300}
            minLength={2} disabled={placing !== null} placeholder="Buscar por nombre o código…"
            itemTemplate={(customer: ErpCustomer) => <span>{customer.name} <small>· {customer.id}</small></span>}
            completeMethod={(event) => search(event.query)}
            onChange={(event) => setCustomerText(event.value as string | ErpCustomer)}
            onSelect={(event) => {
              const customer = event.value as ErpCustomer;
              update({ clienteId: customer.id, name: value.name.trim() ? value.name : customer.name });
            }} />
          <small>{value.clienteId ? `Vinculado al cliente ERP ${value.clienteId}` : 'Sin vincular: elige el cliente para cruzarlo con sus guías.'}</small>
        </label>
      )}

      <label className="ubicacion-editor__field" htmlFor="editor-nombre">Nombre
        <input id="editor-nombre" value={value.name} maxLength={120} disabled={placing !== null}
          placeholder={isClient ? 'Se completa al elegir el cliente' : 'Ej. Cochera Ate'}
          onChange={(event) => update({ name: event.target.value })} />
      </label>

      <label className="ubicacion-editor__field ubicacion-editor__color" htmlFor="editor-color">Color en el mapa
        <input id="editor-color" type="color" value={value.color} disabled={placing !== null}
          onChange={(event) => update({ color: event.target.value })} />
      </label>

      {row && row.geometry.shape === 'circle' && (
        <label className="ubicacion-editor__field" htmlFor="editor-radio">Radio (m)
          <input id="editor-radio" type="number" min={MIN_GEOFENCE_RADIUS} max={MAX_GEOFENCE_RADIUS} step={10}
            value={Math.round(row.geometry.radius)} onChange={(event) => {
              const radius = Number(event.target.value);
              if (Number.isFinite(radius) && radius > 0) onRadiusChange(radius);
            }} />
        </label>
      )}

      <div className="ubicacion-editor__field">
        <span>{row ? 'Forma' : 'Dibuja la forma en el mapa'}</span>
        {row ? (
          <p className="ubicacion-ficha__muted">
            {row.geometry.shape === 'circle'
              ? 'Arrastra el centro para moverla o el borde para cambiar el radio.'
              : 'Arrastra los vértices para cambiar la forma; los puntos intermedios agregan vértices.'}
          </p>
        ) : (
          <div className="ubicacion-editor__tools" role="group" aria-label="Herramienta de dibujo">
            <button type="button" disabled={!valid || placing !== null} onClick={() => start('box')}>
              <i className="pi pi-stop" aria-hidden="true" /> Caja
            </button>
            <button type="button" disabled={!valid || placing !== null} onClick={() => start('circle')}>
              <i className="pi pi-circle" aria-hidden="true" /> Círculo
            </button>
            <button type="button" disabled={!valid || placing !== null} onClick={() => start('polygon')}>
              <i className="pi pi-pencil" aria-hidden="true" /> Dibujo
            </button>
          </div>
        )}
        {!row && !valid && <small>Escribe el nombre para habilitar las herramientas.</small>}
        {placing && (
          <p className="ubicacion-editor__placing" role="status">
            {placing === 'polygon' ? 'Haz clic en el mapa para cada vértice y pulsa Enter para terminar.'
              : 'Haz clic en el mapa donde va el centro.'}
            <button type="button" onClick={onCancelPlacement}>Cancelar</button>
          </p>
        )}
      </div>

      {overlaps.length > 0 && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          Se superpone con {overlaps.map((other) => other.name).join(', ')}.
        </p>
      )}

      {row && (
        <div className="ubicacion-ficha__actions">
          <button type="button" className="ubicaciones__primary" disabled={!valid}
            onClick={() => { onSave({ ...value, name: value.name.trim() }); setSaved(true); }}>
            <i className="pi pi-check" aria-hidden="true" /> Guardar cambios
          </button>
        </div>
      )}
      <small className="ubicacion-ficha__muted" role="status">{saved ? 'Cambios aplicados. ' : ''}{syncText}</small>
    </section>
  );
}
