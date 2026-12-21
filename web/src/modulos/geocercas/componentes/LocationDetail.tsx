import { formatArea } from '../../../utilidades/format';
import { limaToday, useLocationDetail } from '../hooks/useLocationDetail';
import type { AuditEntry, LocationRow } from '../tipos/location.types';
import { findOverlaps } from '../utilidades/geofence-overlap';
import { formatDwell, KIND_LABEL } from '../utilidades/locations.utils';

const AUDIT_LABEL: Record<AuditEntry['action'], string> = {
  CREAR: 'Creada', MODIFICAR: 'Modificada', ACTIVAR: 'Activada', DESACTIVAR: 'Desactivada', IMPORTAR: 'Importada',
};

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });
}

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: 'America/Lima' });
}

interface Props {
  row: LocationRow;
  rows: LocationRow[];
  date: string;
  onDateChange: (date: string) => void;
  onBack: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
}

/** Ficha de una ubicación: ocupación actual, actividad del día y cambios registrados. */
export function LocationDetail({ row, rows, date, onDateChange, onBack, onEdit, onToggleActive }: Props) {
  const { visits, audit, error } = useLocationDetail(row, date);
  const overlaps = row.active ? findOverlaps(row, rows) : [];
  const today = limaToday();

  return (
    <section className="ubicacion-ficha" aria-labelledby="ficha-titulo">
      <button type="button" className="ubicacion-ficha__back" onClick={onBack}>
        <i className="pi pi-arrow-left" aria-hidden="true" /> Ubicaciones
      </button>

      <header className="ubicacion-ficha__head">
        <span className={`ubicaciones__icon ubicaciones__icon--${row.kind}`} style={{ color: row.color }}>
          <i className={row.kind === 'sede' ? 'pi pi-building' : row.kind === 'cliente' ? 'pi pi-map-marker' : 'pi pi-th-large'}
            aria-hidden="true" />
        </span>
        <div>
          <h2 id="ficha-titulo">{row.name}</h2>
          <p>{row.subtitle}</p>
          <span className={`ubicaciones__status ${row.active ? 'is-on' : 'is-off'}`}>{row.active ? 'Activa' : 'Inactiva'}</span>
        </div>
      </header>

      <dl className="ubicacion-ficha__stats">
        <div className="ubicacion-ficha__occupancy">
          <dt>Ocupación actual</dt>
          <dd><strong>{row.vehiclesInside}</strong> {row.vehiclesInside === 1 ? 'vehículo' : 'vehículos'}</dd>
          {row.platesInside.length > 0 && <dd className="ubicacion-ficha__plates">{row.platesInside.join(' · ')}</dd>}
        </div>
        <div><dt>Tipo</dt><dd>{KIND_LABEL[row.kind]}</dd></div>
        <div><dt>Superficie</dt><dd>{formatArea(row.areaM2)}</dd></div>
        <div><dt>Geometría</dt><dd>{row.geometry.shape === 'circle' ? `Círculo de ${Math.round(row.geometry.radius)} m` : `Polígono de ${row.geometry.vertices.length} vértices`}</dd></div>
        <div><dt>Guardada en</dt><dd>{row.storage === 'servidor' ? 'Servidor (todos los usuarios)' : 'Solo este navegador'}</dd></div>
      </dl>

      {overlaps.length > 0 && (
        <p className="ubicacion-ficha__warning" role="note">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          Se superpone con {overlaps.map((other) => other.name).join(', ')}. Un vehículo dentro contará en ambas.
        </p>
      )}
      {!row.editable && (
        <p className="ubicacion-ficha__note">
          Esta geocerca de planta define las salidas y retornos de los camiones. Se cambia con un script en la base de datos, no desde aquí.
        </p>
      )}
      {!row.active && <p className="ubicacion-ficha__note">Desactivada: no se dibuja en el mapa ni la reciben los celulares.</p>}

      <section className="ubicacion-ficha__section" aria-labelledby="ficha-actividad">
        <div className="ubicacion-ficha__section-head">
          <h3 id="ficha-actividad">{date === today ? 'Actividad de hoy' : 'Actividad del día'}</h3>
          <input type="date" value={date} max={today} aria-label="Día de la actividad"
            onChange={(event) => event.target.value && onDateChange(event.target.value)} />
        </div>
        {row.storage !== 'servidor' ? (
          <p className="ubicacion-ficha__muted">Guárdala en el servidor para ver sus entradas y salidas.</p>
        ) : error ? (
          <p className="ubicaciones__error" role="alert">{error}</p>
        ) : visits === null ? (
          <p className="ubicacion-ficha__muted" role="status">Calculando con las lecturas GPS…</p>
        ) : visits.length === 0 ? (
          <p className="ubicacion-ficha__muted">Ningún camión entró ese día.</p>
        ) : (
          <ul className="ubicacion-ficha__visits">
            {visits.slice(0, 40).map((visit) => (
              <li key={`${visit.vehicleId}-${visit.entry}`}>
                <i className={visit.open ? 'pi pi-sign-in' : 'pi pi-sign-out'} aria-hidden="true" />
                <span><strong>{visit.plate}</strong>
                  <small>{visit.open ? 'Sigue dentro' : visit.dwellSeconds < 60 ? 'De paso' : `Permanencia ${formatDwell(visit.dwellSeconds)}`}</small>
                </span>
                <span className="ubicacion-ficha__visit-time">
                  {time(visit.entry)}{visit.dwellSeconds >= 60 ? ` – ${visit.open ? '…' : time(visit.exit)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        <small className="ubicacion-ficha__muted">Calculado con las lecturas GPS: entrada = primera lectura dentro; salida = última.</small>
      </section>

      {row.storage === 'servidor' && row.kind !== 'sede' && (
        <section className="ubicacion-ficha__section" aria-labelledby="ficha-cambios">
          <h3 id="ficha-cambios">Historial de cambios</h3>
          {audit === null ? <p className="ubicacion-ficha__muted" role="status">Cargando…</p>
            : !audit.available ? <p className="ubicacion-ficha__muted">Se empieza a registrar al aplicar el script 029 en la base de datos.</p>
              : audit.entries.length === 0 ? <p className="ubicacion-ficha__muted">Sin cambios registrados.</p>
                : (
                  <ul className="ubicacion-ficha__audit">
                    {audit.entries.slice(0, 10).map((entry) => (
                      <li key={`${entry.date}-${entry.action}`}>
                        <strong>{AUDIT_LABEL[entry.action]}</strong>
                        <span>{entry.user ?? 'Usuario sin nombre'}</span>
                        <time dateTime={entry.date}>{dateTime(entry.date)}</time>
                      </li>
                    ))}
                  </ul>
                )}
        </section>
      )}

      {row.editable && (
        <div className="ubicacion-ficha__actions">
          {row.active && (
            <button type="button" className="ubicaciones__tool" onClick={onEdit}>
              <i className="pi pi-pencil" aria-hidden="true" /> Editar ubicación
            </button>
          )}
          <button type="button" className={`ubicaciones__tool ${row.active ? 'is-danger' : ''}`} onClick={onToggleActive}>
            <i className={row.active ? 'pi pi-eye-slash' : 'pi pi-eye'} aria-hidden="true" /> {row.active ? 'Desactivar' : 'Activar'}
          </button>
        </div>
      )}
    </section>
  );
}
