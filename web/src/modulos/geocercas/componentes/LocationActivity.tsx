import type { LocationRow, ZoneVisit } from '../tipos/location.types';
import { formatDwell } from '../utilidades/locations.utils';

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' });
}

interface Props {
  row: LocationRow;
  date: string;
  today: string;
  visits: ZoneVisit[] | null;
  error: string | null;
  onDateChange: (date: string) => void;
}

/** Pestaña «Actividad»: entradas y salidas de camiones en el día elegido. */
export function LocationActivity({ row, date, today, visits, error, onDateChange }: Props) {
  return (
    <div className="ubicacion-ficha__panel-body">
      <div className="ubicacion-ficha__section-head">
        <h3>{date === today ? 'Actividad de hoy' : 'Actividad del día'}</h3>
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
    </div>
  );
}
