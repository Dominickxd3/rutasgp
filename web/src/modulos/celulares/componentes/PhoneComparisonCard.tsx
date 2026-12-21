import type { MobileLiveDevice } from '../servicios/mobile-devices.service';
import { deviceName, togetherLabel, type VisibleTracks } from '../utilidades/phone-comparison.utils';

interface Props {
  device: MobileLiveDevice;
  visible: VisibleTracks;
  onVisibleChange: (visible: VisibleTracks) => void;
  onFit: () => void;
  onClose: () => void;
}

function formatMeters(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`;
}

/** Ficha del mapa para ver por separado la ruta del celular y la del camión. */
export function PhoneComparisonCard({ device, visible, onVisibleChange, onFit, onClose }: Props) {
  const { comparison, truck } = device;
  const measured = comparison && comparison.pairedSamples > 0 ? comparison : null;

  const together = measured && togetherLabel(measured);

  // Solo se avisa si una ruta aún no tiene nada ajustado. Si ya lo tiene, el tramo
  // más reciente se ve como estimado unos segundos y se ajusta solo.
  const nothingMatched = (track: typeof truck) =>
    Boolean(track?.roadPending) && !track?.road?.some((part) => part.kind === 'matched');
  const adjusting = nothingMatched(device.phone) || nothingMatched(truck);

  return (
    <div className="map-floating-trip-card phone-comparison-card">
      <div className="phone-comparison-card__tracks" role="group" aria-label="Rutas visibles">
        <label className="phone-comparison-card__track">
          <input
            type="checkbox"
            checked={visible.phone}
            onChange={(e) => onVisibleChange({ ...visible, phone: e.target.checked })}
          />
          <span className="phone-comparison-card__line phone-comparison-card__line--phone" aria-hidden="true" />
          <span className="phone-comparison-card__name" title={deviceName(device)}>{deviceName(device)}</span>
          <strong>{device.phoneKm.toFixed(1)} km</strong>
        </label>
        {truck && (
          <label className="phone-comparison-card__track">
            <input
              type="checkbox"
              checked={visible.truck}
              onChange={(e) => onVisibleChange({ ...visible, truck: e.target.checked })}
            />
            <span className="phone-comparison-card__line phone-comparison-card__line--truck" aria-hidden="true" />
            <span className="phone-comparison-card__name">Camión {truck.plate}</span>
            <strong>{(comparison?.truckKm ?? 0).toFixed(1)} km</strong>
          </label>
        )}
      </div>

      {measured ? (
        <div className="trip-card-stats-row">
          <div className="trip-stat-item" title={typeof measured.travelTogetherPct === 'number'
            ? 'Lecturas del camión en movimiento con el celular a 250 m o menos, cuando hay posición comparable'
            : 'Lecturas del celular a 150 m o menos del camión'}>
            <div>
              <strong>{together?.pct ?? 0} %</strong>
              <span>{together?.label ?? 'Juntos'}</span>
            </div>
          </div>
          <div className="trip-stat-item">
            <div>
              <strong>{formatMeters(measured.averageSeparationM ?? 0)}</strong>
              <span title="Promedio de las lecturas emparejadas durante el periodo">Separación media</span>
            </div>
          </div>
          <div className="trip-stat-item">
            <div>
              <strong>{formatMeters(measured.maxSeparationM ?? 0)}</strong>
              <span title="Máximo de las lecturas emparejadas durante el periodo">Separación máxima</span>
            </div>
          </div>
        </div>
      ) : (
        <span className="phone-comparison-card__empty">
          {truck ? 'Sin lecturas de ambos en los mismos minutos' : 'Elija un camión en «Comparar con»'}
        </span>
      )}

      {adjusting && (
        <span className="phone-comparison-card__empty" role="status">
          <i className="pi pi-spin pi-spinner" aria-hidden="true" /> Ajustando a calles…
        </span>
      )}

      <div className="trip-card-actions">
        <button type="button" className="trip-card-detail-btn" onClick={onFit}>
          <span>Ver ruta</span>
          <i className="pi pi-arrow-up-right" aria-hidden="true" />
        </button>
        <button type="button" className="trip-card-close-btn" onClick={onClose} aria-label="Cerrar comparación">
          <i className="pi pi-times" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
