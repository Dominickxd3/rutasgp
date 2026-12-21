import { useEffect, useRef, useState } from 'react';
import { AutoComplete } from 'primereact/autocomplete';

import { askConfirmation } from '../../../compartido/alertas/alerts.store';
import { MAX_GEOFENCE_RADIUS, MIN_GEOFENCE_RADIUS } from '../../../utilidades/geo';
import type { MapStyles } from '../configuracion/map-styles.config';
import { searchErpCustomers, type ErpCustomer } from '../servicios/client-geofences.service';
import type { GeofenceAppearance, GeofenceShape } from '../tipos/geofence.types';
import type { LocationRow } from '../tipos/location.types';
import { findOverlaps } from '../utilidades/geofence-overlap';
import type { PlaceResult } from '../servicios/place-search.service';
import type { ShapeMode } from '../utilidades/shape-mode';
import { LocationStyleFields } from './LocationStyleFields';
import { PlaceSearch } from './PlaceSearch';

type Tool = 'box' | 'circle' | 'polygon';

const MODES: Array<{ mode: ShapeMode; label: string; icon: string; help: string }> = [
  { mode: 'box', label: 'Caja', icon: 'pi-stop',
    help: 'Arrastra una esquina o un lado para cambiar el tamaño: siempre queda como rectángulo.' },
  { mode: 'circle', label: 'Círculo', icon: 'pi-circle', help: 'Arrastra un punto del borde para cambiar el radio.' },
  { mode: 'free', label: 'Libre', icon: 'pi-pencil',
    help: 'Arrastra cada esquina por separado; un punto del medio agrega otra esquina.' },
];

interface Props {
  /** null = nueva ubicación. */
  row: LocationRow | null;
  rows: LocationRow[];
  placing: GeofenceShape | null;
  /** Las zonas operativas solo se guardan en el servidor con el script 029. */
  zonesOnServer: boolean;
  syncText: string;
  /** Colores por categoría (Estilos del mapa). */
  styles: MapStyles;
  /** Recién dibujada: aún no existe en el servidor. */
  isNew: boolean;
  /** La forma se movió y aún no se guarda. */
  geometryDirty: boolean;
  /** Tipo de forma de la geocerca abierta. */
  mode: ShapeMode | null;
  onModeChange: (mode: ShapeMode) => void;
  onStart: (shape: GeofenceShape, appearance: GeofenceAppearance, asBox: boolean) => void;
  onCancelPlacement: () => void;
  onSave: (appearance: GeofenceAppearance) => void;
  onRadiusChange: (radius: number) => void;
  onBack: () => void;
  /** Lleva el mapa a una ubicación registrada o a un lugar encontrado en Google. */
  onGoToLocation: (row: LocationRow) => void;
  onGoToPlace: (place: PlaceResult) => void;
}

/** Alta y edición: datos de la ubicación y forma (caja, círculo o dibujo libre) sobre el mapa. */
export function LocationEditor({
  row, rows, placing, zonesOnServer, syncText, styles, isNew, geometryDirty, mode, onModeChange, onStart, onCancelPlacement, onSave, onRadiusChange, onBack,
  onGoToLocation, onGoToPlace,
}: Props) {
  const [initial] = useState<GeofenceAppearance>(() => ({
    name: row?.name ?? '', purpose: row?.kind === 'zona' ? 'zona' : 'cliente',
    color: row?.colorOverride ?? null, clienteId: row?.clienteId ?? null,
    classification: row?.classification ?? null, erpClassification: row?.erpClassification ?? null,
  }));
  const [value, setValue] = useState<GeofenceAppearance>(initial);
  const [suggestions, setSuggestions] = useState<ErpCustomer[]>([]);
  const [customerText, setCustomerText] = useState<string | ErpCustomer>(row?.clienteId ? row.subtitle : '');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  // Sede: solo nombre y forma (dbo.GPS_Geocercas); no tiene cliente ni tipo que elegir
  const isSede = row?.kind === 'sede';
  const isClient = !isSede && value.purpose === 'cliente';
  const valid = value.name.trim().length > 0;
  const overlaps = row ? findOverlaps(row, rows) : [];
  const update = (change: Partial<GeofenceAppearance>) => setValue((current) => ({ ...current, ...change }));
  // Nada se guarda solo: hay cambios pendientes si se movió la forma o se tocó algún dato
  const dirty = geometryDirty || isNew || JSON.stringify(value) !== JSON.stringify(initial);
  const back = async () => {
    if (row && dirty && !(await askConfirmation({
      danger: true, confirmLabel: 'Sí, descartar', cancelLabel: 'Seguir editando',
      title: isNew ? '¿Descartar la ubicación nueva?' : '¿Descartar los cambios?',
      text: isNew ? 'Todavía no se guardó.' : 'La geocerca vuelve a como estaba.',
    }))) return;
    onBack();
  };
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
      <button type="button" className="ubicacion-ficha__back" onClick={() => void back()} disabled={placing !== null}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> {row && !isNew ? 'Volver a la ficha' : 'Ubicaciones'}
      </button>
      <h2 id="editor-titulo">{row && !isNew ? 'Editar ubicación' : 'Nueva ubicación'}</h2>

      {row && (
        <div className="ubicacion-editor__shape">
          <span id="editor-forma">Forma en el mapa</span>
          <div className="ubicacion-editor__tools" role="group" aria-labelledby="editor-forma">
            {MODES.map((item) => (
              <button key={item.mode} type="button" aria-pressed={mode === item.mode} disabled={mode === null}
                onClick={() => { if (mode !== item.mode) onModeChange(item.mode); }}>
                <i className={`pi ${item.icon}`} aria-hidden="true" /> {item.label}
              </button>
            ))}
          </div>
          <p role="status">{MODES.find((item) => item.mode === mode)?.help} Arrastra el centro para moverla entera.</p>
        </div>
      )}

      <div className="ubicacion-editor__field">
        <span>Buscar el lugar</span>
        <PlaceSearch rows={rows} disabled={placing === 'polygon'} includeCustomers={isClient}
          onGoToLocation={onGoToLocation}
          onGoToPlace={(place) => {
            if (!value.name.trim()) update({ name: place.name.slice(0, 120) });
            onGoToPlace(place);
          }}
          onPickCustomer={(customer) => {
            setCustomerText(customer);
            update({ clienteId: customer.id, erpClassification: customer.classification ?? null,
              name: value.name.trim() ? value.name : customer.name });
          }} />
      </div>

      {isSede && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-info-circle" aria-hidden="true" />
          Geocerca de {row.subtitle}: cambiar su forma afecta la detección de las próximas salidas y retornos de los camiones.
          Lo ya registrado no cambia.
        </p>
      )}

      {!isSede && <fieldset className="ubicacion-editor__kind" disabled={placing !== null}>
        <legend>Tipo de ubicación</legend>
        <label><input type="radio" name="kind" checked={isClient}
          onChange={() => update({ purpose: 'cliente' })} /> Cliente
          <small>Lugar de entrega; se vincula con el ERP</small></label>
        <label><input type="radio" name="kind" checked={!isClient}
          onChange={() => update({ purpose: 'zona', clienteId: null, classification: null })} /> Zona operativa
          <small>{zonesOnServer ? 'Cochera, zona de carga, taller…' : 'Se guarda solo en este navegador hasta aplicar el script 029'}</small></label>
      </fieldset>}

      {isClient && (
        <label className="ubicacion-editor__field" htmlFor="editor-cliente">Cliente del ERP
          <AutoComplete inputId="editor-cliente" value={customerText} suggestions={suggestions} field="name" delay={300}
            minLength={2} disabled={placing !== null} placeholder="Buscar por nombre o código…"
            itemTemplate={(customer: ErpCustomer) => <span>{customer.name} <small>· {customer.id}</small></span>}
            completeMethod={(event) => search(event.query)}
            onChange={(event) => setCustomerText(event.value as string | ErpCustomer)}
            onSelect={(event) => {
              const customer = event.value as ErpCustomer;
              update({ clienteId: customer.id, erpClassification: customer.classification ?? null,
                name: value.name.trim() ? value.name : customer.name });
            }} />
          <small>{value.clienteId ? `Vinculado al cliente ERP ${value.clienteId}` : 'Sin vincular: elige el cliente para cruzarlo con sus guías.'}</small>
        </label>
      )}

      <label className="ubicacion-editor__field" htmlFor="editor-nombre">Nombre
        <input id="editor-nombre" value={value.name} maxLength={120} disabled={placing !== null}
          placeholder={isClient ? 'Se completa al elegir el cliente' : 'Ej. Cochera Ate'}
          onChange={(event) => update({ name: event.target.value })} />
      </label>

      <LocationStyleFields kind={isSede ? 'sede' : isClient ? 'cliente' : 'zona'} linked={Boolean(value.clienteId)}
        erpClassification={value.erpClassification ?? null} classification={value.classification ?? null}
        color={value.color} styles={styles} disabled={placing !== null}
        onChange={(change) => update(change)} />

      {row && row.geometry.shape === 'circle' && (
        <label className="ubicacion-editor__field" htmlFor="editor-radio">Radio (m)
          <input id="editor-radio" type="number" min={MIN_GEOFENCE_RADIUS} max={MAX_GEOFENCE_RADIUS} step={10}
            value={Math.round(row.geometry.radius)} onChange={(event) => {
              const radius = Number(event.target.value);
              if (Number.isFinite(radius) && radius > 0) onRadiusChange(radius);
            }} />
        </label>
      )}

      {!row && <div className="ubicacion-editor__field">
        <span>Dibuja la forma en el mapa</span>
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
        {!valid && <small>Escribe el nombre para habilitar las herramientas.</small>}
        {placing && (
          <p className="ubicacion-editor__placing" role="status">
            {placing === 'polygon' ? 'Haz clic en el mapa para cada vértice y pulsa Enter para terminar.'
              : 'Haz clic en el mapa donde va el centro.'}
            <button type="button" onClick={onCancelPlacement}>Cancelar</button>
          </p>
        )}
      </div>}

      {overlaps.length > 0 && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          Se superpone con {overlaps.map((other) => other.name).join(', ')}.
        </p>
      )}

      {row && (
        <div className="ubicacion-ficha__actions">
          <button type="button" className="ubicaciones__primary" disabled={!valid || !dirty || placing !== null}
            onClick={() => onSave({ ...value, name: value.name.trim() })}>
            <i className="pi pi-check" aria-hidden="true" /> Guardar cambios
          </button>
          <button type="button" className="ubicaciones__secondary" onClick={() => void back()} disabled={placing !== null}>
            {dirty ? 'Descartar' : 'Cerrar'}
          </button>
        </div>
      )}
      <small className="ubicacion-ficha__muted" role="status">
        {row && dirty ? 'Cambios sin guardar: no se aplican hasta pulsar «Guardar cambios». ' : ''}{syncText}
      </small>
    </section>
  );
}
