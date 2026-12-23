import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';

import { CLASSIFICATION_LABEL } from '../configuracion/map-styles.config';
import { limaToday, useLocationDetail } from '../hooks/useLocationDetail';
import { useUbigeos } from '../hooks/useUbigeos';
import type { AuditEntry, LocationRow } from '../tipos/location.types';
import { findOverlaps } from '../utilidades/geofence-overlap';
import { completarLugar } from '../utilidades/ubigeo';
import { KIND_LABEL } from '../utilidades/locations.utils';
import { LocationActivity } from './LocationActivity';
import './ubicacion-ficha.scss';

const AUDIT_LABEL: Record<AuditEntry['action'], string> = {
  CREAR: 'Creada', MODIFICAR: 'Modificada', ACTIVAR: 'Activada', DESACTIVAR: 'Anulada', IMPORTAR: 'Importada',
};

type Tab = 'general' | 'vehiculos' | 'actividad';

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'America/Lima' });
}

function vehicles(count: number): string {
  return count === 1 ? '1 vehículo' : `${count} vehículos`;
}

interface Props {
  row: LocationRow;
  rows: LocationRow[];
  date: string;
  /** Abrir con el historial de modificaciones desplegado (acción «Historial de cambios»). */
  initialHistoryOpen?: boolean;
  onDateChange: (date: string) => void;
  onBack: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
}

/**
 * Ficha de una ubicación (detalle del patrón maestro-detalle): resumen fijo arriba,
 * pestañas General / Vehículos / Actividad y las acciones abajo.
 */
export function LocationDetail({ row, rows, date, initialHistoryOpen = false, onDateChange, onBack, onEdit, onToggleActive }: Props) {
  const { visits, audit, error } = useLocationDetail(row, date);
  const [tab, setTab] = useState<Tab>('general');
  const [historyOpen, setHistoryOpen] = useState(initialHistoryOpen);
  const overlaps = row.active ? findOverlaps(row, rows) : [];
  const today = limaToday();
  // Si aún no se guardó el distrito, se saca del texto de la dirección
  const { lista } = useUbigeos();
  const lugar = completarLugar(row.place, row.address, lista);
  const auditable = row.storage === 'servidor';

  // Otra ubicación abierta: volver a la primera pestaña
  useEffect(() => { setTab('general'); setHistoryOpen(initialHistoryOpen); }, [row.id, initialHistoryOpen]);

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'general', label: 'General' },
    { id: 'vehiculos', label: `Vehículos (${row.vehiclesInside})` },
    { id: 'actividad', label: 'Actividad' },
  ];

  // Flechas izquierda/derecha para cambiar de pestaña (patrón de pestañas accesibles)
  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const index = tabs.findIndex((item) => item.id === tab);
    const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next.id);
    document.getElementById(`ficha-tab-${next.id}`)?.focus();
  };

  return (
    <section className="ubicacion-ficha" aria-labelledby="ficha-titulo" style={{ '--ficha-color': row.color } as CSSProperties}>
      <button type="button" className="ubicacion-ficha__back" onClick={onBack}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> Todas las ubicaciones
      </button>

      <header className="ubicacion-ficha__head">
        <h2 id="ficha-titulo"><i className="ubicacion-ficha__swatch" aria-hidden="true" />{row.name}</h2>
        <p>{row.subtitle}</p>
        <p className="ubicacion-ficha__meta">
          <span className={`ubicaciones__status ${row.active ? 'is-on' : 'is-off'}`}>{row.active ? 'Activa' : 'Anulada'}</span>
          <span aria-hidden="true">·</span> {KIND_LABEL[row.kind]}
        </p>
      </header>

      <dl className="ubicacion-ficha__summary">
        <div>
          <dt>Vehículos en zona</dt>
          <dd className="ubicacion-ficha__big">{row.vehiclesInside}</dd>
        </div>
      </dl>

      {row.kind === 'sede' && (
        <p className="ubicacion-ficha__chip"><i className="pi pi-shield" aria-hidden="true" /> Control de salidas y retornos</p>
      )}
      {overlaps.length > 0 && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          Se superpone con {overlaps.map((other) => other.name).join(', ')}. Un vehículo dentro contará en ambas.
        </p>
      )}
      {!row.active && <p className="ubicacion-ficha__note">Anulada: no se dibuja en el mapa ni la reciben los celulares.</p>}

      <div className="ubicacion-ficha__tabs" role="tablist" aria-label="Secciones de la ubicación" onKeyDown={onTabKey}>
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" id={`ficha-tab-${item.id}`} aria-controls={`ficha-panel-${item.id}`}
            aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      <div className="ubicacion-ficha__panel" role="tabpanel" id={`ficha-panel-${tab}`} aria-labelledby={`ficha-tab-${tab}`}>
        {tab === 'general' && (
          <div className="ubicacion-ficha__panel-body">
            {row.kind !== 'sede' && (
              <section aria-label="Dirección">
                <h3>Dirección</h3>
                {row.address || lugar ? (
                  <dl className="ubicacion-ficha__details">
                    {([['Departamento', lugar?.departamento], ['Provincia', lugar?.provincia], ['Distrito', lugar?.distrito]] as const).map(([label, text]) => (
                      <div key={label}><dt>{label}</dt><dd className={text ? undefined : 'ubicacion-ficha__missing'}>{text ?? 'Sin registrar'}</dd></div>
                    ))}
                    <div className="ubicacion-ficha__address"><dt>Dirección</dt><dd>{row.address ?? 'Sin registrar'}</dd></div>
                  </dl>
                ) : (
                  <p className="ubicacion-ficha__muted">Todavía no tiene dirección. Pulsa «Editar datos y forma»: se toma del mapa y la guardas.</p>
                )}
              </section>
            )}
            <h3>Detalles de ubicación</h3>
            <dl className="ubicacion-ficha__details">
              <div><dt>Tipo</dt><dd>{KIND_LABEL[row.kind]}</dd></div>
              <div><dt>Geometría</dt><dd>{row.geometry.shape === 'circle' ? 'Círculo' : 'Polígono'}</dd></div>
              {row.geometry.shape === 'circle'
                ? <div><dt>Radio</dt><dd>{Math.round(row.geometry.radius)} m</dd></div>
                : <div><dt>Vértices</dt><dd>{row.geometry.vertices.length}</dd></div>}
              {row.updatedAt && <div><dt>Última modificación</dt><dd>{dateTime(row.updatedAt)}</dd></div>}
            </dl>
            {row.otros.length > 0 && (
              <>
                <h3>Clientes en este lugar ({row.otros.length + 1})</h3>
                <ul className="geo-place-customers">
                  {[{ id: row.clienteId ?? 0, name: row.customerName ?? row.name, classification: row.erpClassification, annulled: row.customerAnnulled }, ...row.otros].map((customer) => (
                    <li key={customer.id}><strong>{customer.name}</strong>
                      <small className={customer.annulled ? 'is-void' : undefined}>
                        {customer.annulled ? 'Anulado en el ERP' : customer.classification ? CLASSIFICATION_LABEL[customer.classification] : 'Sin clasificar'}
                      </small></li>
                  ))}
                </ul>
              </>
            )}
            {row.kind === 'sede' && (
              <p className="ubicacion-ficha__note">
                {row.editable
                  ? 'Esta geocerca de sede define las salidas y retornos de los camiones. Sus cambios quedan en el historial.'
                  : 'No se pudieron leer las geocercas de sede: por ahora no se pueden editar.'}
              </p>
            )}
            {auditable && (
              <div className="ubicacion-ficha__history">
                <button type="button" aria-expanded={historyOpen} aria-controls="ficha-historial"
                  onClick={() => setHistoryOpen((open) => !open)}>
                  <i className="pi pi-history" aria-hidden="true" /> Historial de modificaciones
                  <i className={`pi ${historyOpen ? 'pi-chevron-down' : 'pi-chevron-right'}`} aria-hidden="true" />
                </button>
                {historyOpen && (
                  <div id="ficha-historial">
                    {audit === null ? <p className="ubicacion-ficha__muted" role="status">Cargando…</p>
                      : !audit.available ? <p className="ubicacion-ficha__muted">El historial de cambios aún no está activado.</p>
                        : audit.entries.length === 0 ? <p className="ubicacion-ficha__muted">Sin cambios registrados.</p>
                          : (
                            <ul className="ubicacion-ficha__audit">
                              {audit.entries.slice(0, 10).map((entry) => (
                                <li key={`${entry.date}-${entry.action}`}>
                                  <strong>{AUDIT_LABEL[entry.action]}</strong>
                                  <span title={entry.user ?? undefined}>{entry.user ?? 'Usuario sin nombre'}</span>
                                  <time dateTime={entry.date}>{dateTime(entry.date)}</time>
                                </li>
                              ))}
                            </ul>
                          )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'vehiculos' && (
          <div className="ubicacion-ficha__panel-body">
            <h3>{row.active ? `${vehicles(row.vehiclesInside)} dentro ahora` : 'Sin ocupación'}</h3>
            {!row.active ? (
              <p className="ubicacion-ficha__muted">Las ubicaciones anuladas no cuentan vehículos.</p>
            ) : row.platesInside.length === 0 ? (
              <p className="ubicacion-ficha__muted">Ningún camión está dentro en este momento.</p>
            ) : (
              <ul className="ubicacion-ficha__plates">
                {row.platesInside.map((plate) => (
                  <li key={plate}><i className="pi pi-truck" aria-hidden="true" /> {plate}</li>
                ))}
              </ul>
            )}
            <small className="ubicacion-ficha__muted">Según la última posición GPS de cada camión. No incluye celulares.</small>
          </div>
        )}

        {tab === 'actividad' && (
          <LocationActivity row={row} date={date} today={today} visits={visits} error={error} onDateChange={onDateChange} />
        )}
      </div>

      {row.editable && (
        <div className="ubicacion-ficha__actions">
          <button type="button" className="ubicaciones__primary" onClick={onEdit}>
            <i className="pi pi-pencil" aria-hidden="true" /> Editar datos y forma
          </button>
          <button type="button" className={`ubicaciones__tool ${row.active ? 'is-danger' : ''}`} onClick={onToggleActive}>
            <i className={row.active ? 'pi pi-eye-slash' : 'pi pi-eye'} aria-hidden="true" /> {row.active ? 'Anular' : 'Activar'}
          </button>
        </div>
      )}
    </section>
  );
}
