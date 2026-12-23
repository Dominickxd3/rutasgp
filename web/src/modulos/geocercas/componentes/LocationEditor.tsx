import { useEffect, useRef, useState } from 'react';
import { AutoComplete } from 'primereact/autocomplete';

import { askConfirmation } from '../../../compartido/alertas/alerts.store';
import { MAX_GEOFENCE_RADIUS, MIN_GEOFENCE_RADIUS } from '../../../utilidades/geo';
import { CATEGORY_ICON, type MapStyles } from '../configuracion/map-styles.config';
import type { ErpCustomer } from '../servicios/client-geofences.service';
import type { GeofenceAppearance, GeofenceShape, PlaceCustomer } from '../tipos/geofence.types';
import { useNearbyAddress } from '../hooks/useNearbyAddress';
import { useUbigeos } from '../hooks/useUbigeos';
import type { LocationRow } from '../tipos/location.types';
import { clasificacionComun } from '../utilidades/clientes-lugar';
import { completarLugar } from '../utilidades/ubigeo';
import { findOverlaps, findRegistered } from '../utilidades/geofence-overlap';
import type { PlacePin } from '../tipos/locations-map.types';
import type { PlaceResult } from '../servicios/place-search.service';
import type { ShapeMode } from '../utilidades/shape-mode';
import { LocationStyleFields } from './LocationStyleFields';
import { LugarFields } from './LugarFields';
import { customerOption, PlaceCustomers, useCustomerSearch } from './PlaceCustomers';
import { PlaceSearch } from './PlaceSearch';
import { ShapeTools, shapeHelp } from './ShapeTools';
import './nueva-geocerca.scss';

interface Props {
  /** null = nueva ubicación. */
  row: LocationRow | null;
  rows: LocationRow[];
  placing: GeofenceShape | null;
  /** Las zonas operativas solo se guardan en el servidor con el script 029. */
  zonesOnServer: boolean;
  /** Se pueden guardar varios clientes en una geocerca (script 038). */
  shared: boolean;
  /** Se puede guardar la dirección (script 040). */
  withAddress: boolean;
  /** También departamento, provincia y distrito (script 041). */
  withPlace: boolean;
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
  /** `discarded`: tenía cambios que no se guardaron. */
  onBack: (discarded: boolean) => void;
  /** Lleva el mapa a un lugar encontrado en Google. */
  onGoToPlace: (place: PlaceResult) => void;
  /** Lugar buscado, marcado en rojo en el mapa. */
  place: PlacePin | null;
  onClearPlace: () => void;
  onAdjustPlace: () => void;
  /** Vuelve al punto que dio Google. */
  onResetPlace: () => void;
  /** Las sedes no se crean aquí: se abre la que ya existe. */
  onEditSede: (row: LocationRow) => void;
  /** Abre la ficha de una geocerca que ya existía. */
  onOpenRegistered: (row: LocationRow) => void;
}

/** Alta y edición de una geocerca: dirección, tipo, datos y forma sobre el mapa. */
export function LocationEditor({
  row, rows, placing, zonesOnServer, shared, withAddress, withPlace, syncText, styles, isNew, geometryDirty, mode, onModeChange, onStart, onCancelPlacement, onSave, onRadiusChange, onBack,
  onGoToPlace, place, onClearPlace, onAdjustPlace, onResetPlace, onEditSede, onOpenRegistered,
}: Props) {
  const [initial] = useState<GeofenceAppearance>(() => ({
    name: row?.name ?? '', purpose: row?.kind === 'zona' ? 'zona' : 'cliente',
    color: row?.colorOverride ?? null, clienteId: row?.clienteId ?? null, otros: row?.otros ?? [], address: row?.address ?? null, place: row?.place ?? null,
    classification: row?.classification ?? null, erpClassification: row?.erpClassification ?? null,
  }));
  const [value, setValue] = useState<GeofenceAppearance>(initial);
  const { suggestions, search } = useCustomerSearch();
  /** Con un solo cliente su nombre es el de la geocerca; un lugar con varios tiene el suyo. */
  const [customerName, setCustomerName] = useState(row?.otros.length ? row.customerName ?? '' : row?.name ?? '');
  /** Eligió «Sede» en una geocerca nueva. */
  const [sedeChosen, setSedeChosen] = useState(false);

  // Sede: solo nombre y forma (dbo.GPS_Geocercas); no tiene cliente ni tipo que elegir
  const isSede = row?.kind === 'sede';
  const isClient = !isSede && !sedeChosen && value.purpose === 'cliente';
  // Regla del negocio: la geocerca de un cliente siempre lleva su cliente del ERP
  const linked = !isClient || Boolean(value.clienteId);
  const otros = value.otros ?? [];
  const several = isClient && otros.length > 0;
  const common = clasificacionComun(value.erpClassification ?? null, otros);
  const valid = value.name.trim().length > 0 && linked;
  const registered = isSede || sedeChosen ? [] : findRegistered(
    { id: row?.id ?? null, clienteIds: isClient && value.clienteId ? [value.clienteId, ...otros.map((item) => item.id)] : [], geometry: row?.geometry ?? null, point: place },
    rows.filter((item) => item.kind !== 'sede'));
  // El mismo cliente en el mismo lugar es la misma geocerca: no se crea dos veces
  const repeated = (!row || isNew) && registered.some((item) => item.sameClient && item.samePlace);
  const overlaps = row ? findOverlaps(row, rows).filter((other) => !registered.some(({ location }) => location.id === other.id)) : [];
  const update = (change: Partial<GeofenceAppearance>) => setValue((current) => ({ ...current, ...change }));
  const ubigeos = useUbigeos();
  /** Lo eligió la persona: ya no se cambia solo. */
  const lugarElegido = useRef(false);
  /** Lugar que corresponde a una dirección; sin el script 041 no hay dónde guardarlo. */
  const lugarDe = (address: string | null, lugar: GeofenceAppearance['place']): Partial<GeofenceAppearance> =>
    (withPlace ? { place: completarLugar(lugar, address, ubigeos.lista) } : {});
  // Ya tenía dirección pero no distrito: primero se saca de su propio texto, sin consultar a Google
  const lugar = value.place?.distrito || lugarElegido.current ? value.place ?? null
    : completarLugar(value.place, value.address, ubigeos.lista);
  const faltaLugar = withPlace && ubigeos.ready && !lugarElegido.current && !lugar?.distrito;
  const nearby = useNearbyAddress(row?.geometry ?? null, withAddress && !isSede && (!value.address || faltaLugar), (found, automatic) =>
    setValue((current) => {
      // Si mientras tanto se escribió una dirección, se respeta; solo se completa el lugar
      if (automatic && current.address) {
        return lugarElegido.current || current.place?.distrito ? current : { ...current, ...lugarDe(null, found.lugar) };
      }
      lugarElegido.current = false;
      return { ...current, address: found.address, ...lugarDe(found.address, found.lugar) };
    }));
  useEffect(() => {
    if (withPlace && !isSede && lugar?.distrito && !value.place?.distrito) setValue((current) => ({ ...current, place: lugar }));
  }, [withPlace, isSede, lugar, value.place]);
  // Nada se guarda solo: hay cambios pendientes si se movió la forma o se tocó algún dato
  const dirty = geometryDirty || isNew || JSON.stringify(value) !== JSON.stringify(initial);
  const back = async () => {
    if (row && dirty && !(await askConfirmation({
      danger: true, confirmLabel: 'Sí, descartar', cancelLabel: 'Seguir editando',
      title: isNew ? '¿Descartar la ubicación nueva?' : '¿Descartar los cambios?',
      text: isNew ? 'Todavía no se guardó.' : 'La geocerca vuelve a como estaba.',
    }))) return;
    onBack(Boolean(row) && dirty);
  };
  const openRegistered = async (target: LocationRow) => {
    if (row && dirty && !(await askConfirmation({ danger: true, title: '¿Salir sin guardar?', confirmLabel: 'Sí, salir',
      cancelLabel: 'Seguir editando', text: `Se abrirá «${target.name}» y lo que hiciste aquí se descarta.` }))) return;
    onOpenRegistered(target);
  };
  const pickShape = (next: ShapeMode) => {
    if (row) { onModeChange(next); return; }
    onStart(next === 'free' ? 'polygon' : 'circle', { ...value, name: value.name.trim() }, next === 'box');
  };
  const sedes = rows.filter((item) => item.kind === 'sede' && item.active);

  const pickCustomer = (customer: ErpCustomer) => {
    const name = customer.name.slice(0, 120);
    setCustomerName(name);
    update({ clienteId: customer.id, erpClassification: customer.classification ?? null,
      otros: otros.filter((item) => item.id !== customer.id), ...(several ? {} : { name }) });
  };
  const changeOthers = (next: PlaceCustomer[]) => update({ otros: next,
    ...(!next.length ? { name: customerName } : several ? {} : { name: place?.name.slice(0, 120) ?? '' }) });

  return (
    <section className="ubicacion-ficha ubicacion-editor" aria-labelledby="editor-titulo">
      <button type="button" className="ubicacion-ficha__back" onClick={() => void back()} disabled={placing !== null}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> {row && !isNew ? 'Volver a la ficha' : 'Ubicaciones'}
      </button>
      <h2 id="editor-titulo">{row && !isNew ? 'Editar geocerca' : 'Nueva geocerca'}</h2>

      <div className="ubicacion-editor__field">
        <span>Buscar dirección</span>
        <PlaceSearch disabled={placing === 'polygon'}
          located={place?.name ?? null} onClear={onClearPlace}
          onGoToPlace={(place) => {
            // La dirección no es el cliente: solo sirve de nombre para una zona
            if (!isClient && !value.name.trim()) update({ name: place.name.slice(0, 120) });
            if (withAddress && !isSede) {
              const address = (place.address || place.name).slice(0, 250);
              lugarElegido.current = false;
              update({ address, ...lugarDe(address, place.lugar) });
            }
            onGoToPlace(place);
          }} />
        {place && (
          <div className="geo-place" role="status">
            <i className="pi pi-map-marker" aria-hidden="true" />
            <div>
              <strong>{place.name}</strong>
              {place.address && <small>{place.address}</small>}
              <em>{place.previous.length ? 'Punto ajustado a mano' : 'Ubicación localizada'}</em>
              {!row && <button type="button" onClick={onAdjustPlace}>Ajustar punto en el mapa</button>}
              {!row && place.previous.length > 0 && (
                <button type="button" onClick={onResetPlace} disabled={placing !== null}>Volver al punto de Google</button>
              )}
            </div>
          </div>
        )}
      </div>

      {isSede && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-info-circle" aria-hidden="true" />
          Geocerca de {row.subtitle}: cambiar su forma afecta la detección de las próximas salidas y retornos de los camiones.
          Lo ya registrado no cambia.
        </p>
      )}

      {!isSede && <fieldset className="geo-section geo-kind" disabled={placing !== null}>
        <legend>Tipo de ubicación</legend>
        <div className="geo-options">
          <button type="button" className="geo-option" aria-pressed={isClient}
            onClick={() => { setSedeChosen(false); update({ purpose: 'cliente', ...(value.clienteId ? {} : { name: customerName }) }); }}>
            <i className={CATEGORY_ICON.sin_clasificar} aria-hidden="true" /> Cliente
          </button>
          {!row && (
            <button type="button" className="geo-option" aria-pressed={sedeChosen} onClick={() => setSedeChosen(true)}>
              <i className={CATEGORY_ICON.sede} aria-hidden="true" /> Sede
            </button>
          )}
          <button type="button" className="geo-option" aria-pressed={!isClient && !sedeChosen}
            onClick={() => { setSedeChosen(false); setCustomerName(''); update({ purpose: 'zona', clienteId: null, classification: null, erpClassification: null, otros: [] }); }}>
            <i className={CATEGORY_ICON.zona} aria-hidden="true" /> Zona
          </button>
        </div>
        {!isClient && !sedeChosen && (
          <small>Lugar propio que no es cliente ni sede: cochera, taller, zona de carga…{!zonesOnServer && ' Por ahora solo se verá en este navegador.'}</small>
        )}
      </fieldset>}

      {sedeChosen && (
        <div className="geo-sede" role="note">
          <p>Con la sede se detectan las salidas y los ingresos de los camiones, por eso no se crea otra desde aquí. Puedes cambiar la forma de la actual.</p>
          {sedes.map((sede) => (
            <button key={sede.id} type="button" onClick={() => onEditSede(sede)}>
              <i className="pi pi-pencil" aria-hidden="true" /> Editar «{sede.name}»
            </button>
          ))}
        </div>
      )}

      {!sedeChosen && <>
      {/* Un solo campo: lo que se elige del ERP es el nombre que se muestra */}
      {isClient ? (
        <label className="ubicacion-editor__field" htmlFor="editor-nombre">Cliente
          <AutoComplete inputId="editor-nombre" value={customerName} suggestions={suggestions} field="name" delay={300}
            minLength={3} maxLength={120} disabled={placing !== null} placeholder="Buscar por nombre, código o RUC…"
            showEmptyMessage emptyMessage="No está en el ERP. Regístralo ahí para crear su geocerca."
            itemTemplate={customerOption}
            completeMethod={(event) => search(event.query)}
            onChange={(event) => {
              const next = event.value as string | ErpCustomer | null;
              if (next && typeof next === 'object') pickCustomer(next);
              // Al escribir otro nombre deja de estar vinculado al cliente anterior
              else {
                setCustomerName(next ?? '');
                update({ clienteId: null, erpClassification: null, ...(several ? {} : { name: next ?? '' }) });
              }
            }} />
          {!value.clienteId && <small className="geo-required" role="status">Obligatorio: busca al cliente y elígelo de la lista.</small>}
        </label>
      ) : (
        <label className="ubicacion-editor__field" htmlFor="editor-nombre">Nombre
          <input id="editor-nombre" value={value.name} maxLength={120} disabled={placing !== null}
            placeholder="Ej. Cochera Ate" onChange={(event) => update({ name: event.target.value })} />
        </label>
      )}

      {withAddress && !isSede && (
        <div className="ubicacion-editor__field">
          <label htmlFor="editor-direccion">Dirección</label>
          <input id="editor-direccion" value={value.address ?? ''} maxLength={250} disabled={placing !== null}
            placeholder="Ej. Jr. Los Pinos 123, San Juan de Lurigancho, Lima"
            onChange={(event) => update({ address: event.target.value || null })}
            onBlur={() => {
              // Se corrigió el distrito en el texto: los tres campos lo siguen, salvo que se hayan elegido a mano
              const escrito = lugarElegido.current ? null : completarLugar(null, value.address, ubigeos.lista);
              if (withPlace && escrito && escrito.distrito !== value.place?.distrito) update({ place: escrito });
            }} />
          {row && (
            <button type="button" className="geo-nearby" onClick={nearby.take} disabled={placing !== null || nearby.status === 'loading'}>
              <i className="pi pi-map-marker" aria-hidden="true" /> {nearby.status === 'loading' ? 'Buscando la dirección…' : 'Tomar la dirección del mapa'}
            </button>
          )}
          <small role="status">{nearby.error ?? (nearby.status === 'found'
            ? 'Aproximada: es la calle más cercana en Google. Corrige el número y guarda.'
            : 'Es el texto que se ve en la ficha. Corrígelo si Google no dio la dirección exacta.')}</small>
        </div>
      )}

      {withAddress && !isSede && (
        <LugarFields value={lugar} lista={ubigeos.lista} disabled={placing !== null} readOnly={!withPlace}
          onChange={(place) => { lugarElegido.current = true; update({ place }); }} />
      )}

      {isClient && value.clienteId && (shared || several) && (
        <PlaceCustomers mainId={value.clienteId} customers={otros} disabled={placing !== null} onChange={changeOthers} />
      )}
      {several && (
        <label className="ubicacion-editor__field" htmlFor="editor-lugar">Nombre del lugar
          <input id="editor-lugar" value={value.name} maxLength={120} disabled={placing !== null}
            placeholder="Ej. Mercado Chosica" onChange={(event) => update({ name: event.target.value })} />
          {!value.name.trim() && <small className="geo-required" role="status">Obligatorio: así se verá en el mapa.</small>}
        </label>
      )}

      {registered.length > 0 && (
        <div className="geo-registered" role="alert">
          <strong>{repeated ? 'Esta geocerca ya está creada' : 'Ya hay geocercas creadas'}</strong>
          <ul>
            {registered.slice(0, 5).map(({ location, sameClient, samePlace }) => (
              <li key={location.id}>
                <span>«{location.name}» <em className={location.active ? 'is-active' : 'is-void'}>{location.active ? 'Activa' : 'Anulada'}</em>
                  <small>{sameClient && samePlace ? 'Mismo cliente y misma ubicación' : sameClient ? 'Mismo cliente, otra ubicación' : 'Misma ubicación'}</small></span>
                <button type="button" disabled={placing !== null} onClick={() => void openRegistered(location)}>Ver ficha</button>
              </li>
            ))}
          </ul>
          {repeated && <p>No hace falta crear otra: abre su ficha para editarla{registered.some((item) => item.sameClient && item.samePlace && !item.location.active) && ' o volver a activarla'}.</p>}
          {shared && !repeated && registered.some((item) => item.samePlace && !item.sameClient && item.location.active && item.location.kind === 'cliente')
            && <p>Si es el mismo local o mercado, abre su ficha y agrega ahí a este cliente.</p>}
        </div>
      )}

      {linked && <LocationStyleFields kind={isSede ? 'sede' : isClient ? 'cliente' : 'zona'} linked={Boolean(value.clienteId)}
        erpClassification={common} mixed={several && common === null} classification={value.classification ?? null}
        color={value.color} styles={styles} disabled={placing !== null} showColor={row !== null && !isNew}
        onChange={(change) => update(change)} />}

      {row && row.geometry.shape === 'circle' && (
        <label className="ubicacion-editor__field" htmlFor="editor-radio">Radio (m)
          <input id="editor-radio" type="number" min={MIN_GEOFENCE_RADIUS} max={MAX_GEOFENCE_RADIUS} step={10}
            value={Math.round(row.geometry.radius)} onChange={(event) => {
              const radius = Number(event.target.value);
              if (Number.isFinite(radius) && radius > 0) onRadiusChange(radius);
            }} />
        </label>
      )}

      <div className="geo-section">
        <h3 id="editor-forma">Delimitar geocerca</h3>
        <ShapeTools mode={row ? mode : null} labelledBy="editor-forma" onPick={pickShape}
          disabled={row ? mode === null : !valid || repeated || placing !== null} />
        {row ? <small role="status">{shapeHelp(mode)} Arrastra el centro para moverla entera.</small>
          : repeated ? null
            : !valid ? <small>{several && value.clienteId ? 'Escribe el nombre del lugar para habilitar las formas.' : isClient ? 'Elige primero al cliente para habilitar las formas.' : 'Busca una dirección o escribe el nombre para habilitar las formas.'}</small>
            : !placing && <small>{place ? 'Rectángulo y círculo se dibujan alrededor del marcador rojo.' : 'Elige una forma y toca el mapa.'}</small>}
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

      </>}

      <div className="ubicacion-ficha__actions geo-actions">
        <button type="button" className="ubicaciones__primary" disabled={!row || !valid || repeated || !dirty || placing !== null}
          title={row ? undefined : 'Primero delimita la geocerca en el mapa'}
          onClick={() => onSave({ ...value, name: value.name.trim(), address: value.address?.trim() || null })}>
          {row && !isNew ? 'Guardar cambios' : 'Guardar geocerca'}
        </button>
        {row && (
          <button type="button" className="ubicaciones__secondary" onClick={() => void back()} disabled={placing !== null}>
            {dirty ? 'Descartar' : 'Cerrar'}
          </button>
        )}
      </div>
      <small className="ubicacion-ficha__muted" role="status">
        {row && dirty ? 'Cambios sin guardar: no se aplican hasta pulsar «Guardar». ' : ''}{syncText}
      </small>
    </section>
  );
}
