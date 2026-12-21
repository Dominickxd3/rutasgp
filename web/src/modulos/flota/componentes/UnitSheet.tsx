import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { FleetUnit } from '../tipos/fleet.types';
import { placeDetail, type UnitPlace } from '../utilidades/unit-location.utils';
import {
  communicationLabel, communicationState, getUnitStatus, signalAgeMinutes, signalAgeText, unitStatusLabel,
} from '../utilidades/unit-status.utils';
import { formatNumber, unitSignalDate } from '../../../utilidades/format';

interface UnitSheetProps {
  unit: FleetUnit;
  place: UnitPlace | undefined;
  onClose: () => void;
}

const time = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Ficha del vehículo: datos operativos arriba; los técnicos, en una sección desplegable. */
export function UnitSheet({ unit, place, onClose }: UnitSheetProps) {
  const navigate = useNavigate();
  const [technical, setTechnical] = useState(false);
  const status = getUnitStatus(unit);
  const comm = communicationState(unit.fecha);
  const age = signalAgeMinutes(unit.fecha);
  const signal = unitSignalDate(unit.fecha);
  const plate = encodeURIComponent(unit.placa);

  const metrics = [
    { icon: 'pi-gauge', label: 'Velocidad', value: `${unit.velocidad} km/h` },
    { icon: 'pi-bolt', label: 'Voltaje', value: unit.bateria === null ? '—' : `${formatNumber(unit.bateria)} V` },
    { icon: 'pi-directions', label: 'Kilometraje', value: unit.kilometraje === null ? '—' : `${formatNumber(unit.kilometraje, 0)} km` },
    { icon: 'pi-clock', label: 'Última señal', value: signal ? time.format(signal) : 'Sin dato' },
  ];

  return (
    <section className="unit-sheet" aria-labelledby="unit-sheet-plate">
      <header className="unit-sheet__head">
        <span className="unit-sheet__icon" aria-hidden="true"><i className="pi pi-truck" /></span>
        <div>
          <h2 id="unit-sheet-plate">{unit.placa}</h2>
          {comm === 'offline'
            ? <span className="unit-dot unit-dot--offline">{communicationLabel.offline}</span>
            : <span className={`unit-dot unit-dot--${status}`}>{unitStatusLabel[status]}</span>}
        </div>
        <button type="button" className="unit-sheet__close" onClick={onClose} aria-label="Volver a la lista de vehículos"
          title="Volver a la lista">
          <i className="pi pi-times" aria-hidden="true" />
        </button>
      </header>

      <dl className="unit-sheet__metrics">
        {metrics.map((metric) => (
          <div key={metric.label}>
            <dt><i className={`pi ${metric.icon}`} aria-hidden="true" /> {metric.label}</dt>
            <dd>{metric.value}</dd>
          </div>
        ))}
      </dl>

      <div className="unit-sheet__place">
        <i className="pi pi-map-marker" aria-hidden="true" />
        <div>
          <small>Ubicación actual</small>
          <span>{placeDetail(place)}</span>
        </div>
      </div>

      {comm !== 'online' && (
        <p className={`unit-sheet__signal is-${comm}`} role="status">
          <i className="pi pi-exclamation-triangle" aria-hidden="true" />
          {age === null ? 'El GPS no informó la hora de su última señal.' : `Última señal ${signalAgeText(age)}`}
        </p>
      )}

      <div className="unit-sheet__actions">
        <button type="button" className="unit-sheet__btn" onClick={() => navigate(`/monitoreo/historial?placa=${plate}`)}>
          <i className="pi pi-history" aria-hidden="true" /> Historial
        </button>
        <button type="button" className="unit-sheet__btn unit-sheet__btn--primary"
          onClick={() => navigate(`/monitoreo/recorridos?placa=${plate}`)}>
          <i className="pi pi-directions" aria-hidden="true" /> Ver recorrido
        </button>
      </div>

      <div className="unit-sheet__technical">
        <button type="button" aria-expanded={technical} onClick={() => setTechnical((value) => !value)}>
          Información técnica <i className={`pi ${technical ? 'pi-chevron-up' : 'pi-chevron-down'}`} aria-hidden="true" />
        </button>
        {technical && (
          <dl>
            <div><dt>Comunicación GPS</dt><dd>{communicationLabel[comm]}</dd></div>
            <div><dt>Estado del motor</dt><dd>{unit.estadoMotor || (unit.motorEncendido ? 'Encendido' : 'Apagado')}</dd></div>
            <div><dt>Coordenadas</dt><dd>{unit.latitud.toFixed(5)}, {unit.longitud.toFixed(5)}</dd></div>
            <div><dt>Orientación</dt><dd>{Math.round(unit.orientacion)}°</dd></div>
            <div><dt>ID del GPS</dt><dd>{unit.idUnidad}</dd></div>
            {unit.modulo && <div><dt>Módulo</dt><dd>{unit.modulo}</dd></div>}
            {unit.cliente && <div><dt>Cliente asignado</dt><dd>{unit.cliente}</dd></div>}
          </dl>
        )}
      </div>
    </section>
  );
}
