import type { VehicleKind, UnitFeatureProperties } from './map.types';
import type { FeatureCollection, Point } from 'geojson';
import { escapeHtml, formatNumber, formatUnitDate, unitSignalDate } from '../../../utilidades/format';
import type { FleetUnit } from '../../flota/tipos/fleet.types';
import { placeDetail, type UnitPlace } from '../../flota/utilidades/unit-location.utils';
import { communicationLabel, unitMarkerState, unitStatusLabel } from '../../flota/utilidades/unit-status.utils';
import { CAR_PLATES } from './map.config';
export function vehicleKind(unit: FleetUnit): VehicleKind {
  const normalizedPlate = unit.placa.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CAR_PLATES.has(normalizedPlate) ? 'car' : 'truck';
}
const signalTime = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Hora si la señal es de hoy; con fecha si es de otro día. */
function signalText(fecha: string | null): string {
  const signal = unitSignalDate(fecha);
  return signal && signal.toDateString() === new Date().toDateString() ? signalTime.format(signal) : formatUnitDate(fecha);
}

/** Ventana del vehículo en el mapa: los mismos datos, términos y orden que la ficha de En vivo. */
export function buildPopupHtml(unit: FleetUnit, place?: UnitPlace): string {
  const state = unitMarkerState(unit);
  const metrics: Array<[icon: string, label: string, value: string]> = [
    ['pi-gauge', 'Velocidad', `${unit.velocidad} km/h`],
    ['pi-bolt', 'Voltaje', unit.bateria === null ? '—' : `${formatNumber(unit.bateria)} V`],
    ['pi-directions', 'Kilometraje', unit.kilometraje === null ? '—' : `${formatNumber(unit.kilometraje, 0)} km`],
    ['pi-clock', 'Última señal', signalText(unit.fecha)],
  ];
  return `
    <article class="unit-popup">
      <header class="unit-popup__head">
        <span class="unit-popup__icon" aria-hidden="true"><i class="pi pi-truck"></i></span>
        <div>
          <strong>${escapeHtml(unit.placa)}</strong>
          <span class="unit-popup__status is-${state}">${state === 'offline' ? communicationLabel.offline : unitStatusLabel[state]}</span>
        </div>
      </header>
      <dl class="unit-popup__grid">
        ${metrics.map(([icon, label, value]) => `<div><dt><i class="pi ${icon}" aria-hidden="true"></i> ${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}
      </dl>
      ${place ? `<p class="unit-popup__place"><i class="pi pi-map-marker" aria-hidden="true"></i> ${escapeHtml(placeDetail(place))}</p>` : ''}
    </article>
  `;
}
export function buildFeatureCollection(
  units: FleetUnit[],
): FeatureCollection<Point, UnitFeatureProperties> {
  return {
    type: 'FeatureCollection',
    features: units.map((unit) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [unit.longitud, unit.latitud],
      },
      properties: {
        idUnidad: unit.idUnidad,
        placa: unit.placa,
        icon: `fleet-${vehicleKind(unit)}-${unit.velocidad > 0 ? 'moving' : 'stopped'}`,
        moving: unit.velocidad > 0 ? 1 : 0,
      },
    })),
  };
}
