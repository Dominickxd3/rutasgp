import { useRef, useState } from 'react';
import { AutoComplete } from 'primereact/autocomplete';
import { Button } from 'primereact/button';
import { ColorPicker } from 'primereact/colorpicker';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';
import { useGeofenceAppearance } from '../hooks/useGeofenceAppearance';
import { validGeofenceColor } from '../utilidades/geofence-appearance.utils';
import type { GeofenceAppearance, GeofencePurpose, GeofenceRecord, GeofenceShape } from '../tipos/geofence.types';
import { GEOFENCE_COLORS, GEOFENCE_PURPOSE_OPTIONS } from '../configuracion/geofence.config';
import { searchErpCustomers, type ErpCustomer } from '../servicios/client-geofences.service';
import { useAppState } from '../../../contexto/AppStateContext';

interface Props {
  selected: GeofenceRecord | null; placing: boolean;
  onApply: (value: GeofenceAppearance) => void;
  onStart: (shape: GeofenceShape, value: GeofenceAppearance) => void;
}

const SYNC_TEXT = {
  loading: 'Cargando geocercas de clientes del servidor…',
  saving: 'Guardando en el servidor…',
  saved: 'Las geocercas de clientes se guardan en el servidor y las reciben los celulares. Las demás zonas se guardan en este navegador.',
  error: '',
};

export function GeofenceAppearanceForm({ selected, placing, onApply, onStart }: Props) {
  const form = useGeofenceAppearance(selected);
  const { clientGeofenceSync } = useAppState();
  const [suggestions, setSuggestions] = useState<ErpCustomer[]>([]);
  const [searchText, setSearchText] = useState<string | ErpCustomer>('');
  const searchAbort = useRef<AbortController | null>(null);
  const isClient = form.value.purpose === 'cliente';
  // color null = automático: se muestra el de su tipo y se puede guardar así
  const shownColor = form.value.color ?? GEOFENCE_COLORS[form.value.purpose];
  const valid = !!form.value.name.trim() && (form.value.color === null || validGeofenceColor(form.value.color));

  const search = (query: string) => {
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    searchErpCustomers(query, controller.signal)
      .then(setSuggestions)
      .catch(() => { if (!controller.signal.aborted) setSuggestions([]); });
  };

  return <section className="geofence-appearance" aria-label="Nombre y color de geocerca">
    <SelectButton value={form.mode} allowEmpty={false} disabled={placing}
      options={[{ label: 'Nueva zona', value: 'new' }, { label: 'Editar seleccionada', value: 'edit', disabled: !selected }]}
      onChange={event => { form.setMode(event.value as 'new' | 'edit'); setSearchText(''); }} />
    <div className="geofence-appearance__row">
      <label htmlFor="geofence-purpose">Tipo de zona
        <Dropdown inputId="geofence-purpose" value={form.value.purpose} options={GEOFENCE_PURPOSE_OPTIONS}
          disabled={placing || (form.mode === 'edit' && !!selected?.sedeNombre)}
          onChange={event => form.changePurpose(event.value as GeofencePurpose)} /></label>
      <label htmlFor="geofence-color">Color
        <div className="geofence-appearance__color"><ColorPicker inputId="geofence-color" format="hex"
          value={shownColor.slice(1)} disabled={placing}
          onChange={event => { if (typeof event.value === 'string') form.update({ color: `#${event.value}` }); }} />
          <span>{form.value.color === null ? 'Automático' : shownColor.toUpperCase()}</span></div></label>
    </div>
    {isClient && (
      <label htmlFor="geofence-customer">Cliente del ERP
        <AutoComplete inputId="geofence-customer" value={searchText} suggestions={suggestions}
          field="name" delay={300} minLength={2} disabled={placing} forceSelection={false}
          placeholder="Buscar por nombre o código..."
          itemTemplate={(customer: ErpCustomer) => <span>{customer.name} <small>· {customer.id}</small></span>}
          completeMethod={event => search(event.query)}
          onChange={event => setSearchText(event.value as string | ErpCustomer)}
          onSelect={event => {
            const customer = event.value as ErpCustomer;
            form.update({ clienteId: customer.id, name: customer.name });
          }} />
        {form.value.clienteId
          ? <small className="geofence-appearance__linked">Vinculado al cliente ERP {form.value.clienteId}</small>
          : <small>Sin vincular: elige el cliente para cruzarlo luego con sus guías.</small>}
      </label>
    )}
    <label htmlFor="geofence-name">{isClient ? 'Nombre a mostrar' : 'Nombre de la zona'}
      <InputText id="geofence-name" value={form.value.name} maxLength={120} disabled={placing}
        onChange={event => form.update({ name: event.target.value })}
        placeholder={isClient ? 'Se completa al elegir el cliente' : 'Ej. Zona de carga'} /></label>
    {form.mode === 'edit' ? <Button label="Guardar nombre y color" icon="pi pi-check" size="small" disabled={!valid || !selected || placing}
      onClick={() => onApply(form.value)} /> : <div className="geofence-panel__shape-actions">
      <Button label="Nuevo círculo" icon="pi pi-circle" size="small" outlined disabled={!valid || placing}
        onClick={() => onStart('circle', form.value)} />
      <Button label="Nuevo polígono" icon="pi pi-pencil" size="small" outlined disabled={!valid || placing}
        onClick={() => onStart('polygon', form.value)} />
    </div>}
    {clientGeofenceSync.status === 'error'
      ? <small className="geofence-appearance__error">{clientGeofenceSync.error}</small>
      : <small>{SYNC_TEXT[clientGeofenceSync.status]}</small>}
  </section>;
}
