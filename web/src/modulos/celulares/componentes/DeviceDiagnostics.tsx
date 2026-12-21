import type { ApkVersion } from '../hooks/useApkVersion';
import type { MobileDevice } from '../servicios/mobile-devices.service';
import { batteryTone, diagnosticRows, diagnosticsAreFresh } from '../utilidades/device-diagnostics';
import { formatAgo } from '../utilidades/device-format';

/** Estado técnico que informa la app. Lo que no informa dice «No disponible», nunca un valor supuesto. */
export function DeviceDiagnostics({ device, now, latestApk }: { device: MobileDevice; now: number; latestApk: ApkVersion | null }) {
  const data = device.diagnostics ?? null;
  const battery = data?.batteryPercent ?? null;
  const fresh = diagnosticsAreFresh(device, now);
  const tone = battery === null || !fresh ? 'neutral' : batteryTone(battery, data?.charging ?? null);

  return (
    <section className="celular-ficha__section" aria-labelledby="celular-diagnostico">
      <h3 id="celular-diagnostico">Diagnóstico del equipo</h3>
      <p className="celulares__muted">
        {data ? `${fresh ? 'Actualizado' : 'Dato antiguo:'} ${formatAgo(data.observedAt, now).toLowerCase()}`
          : 'La versión instalada en este celular todavía no envía estos datos.'}
      </p>
      <div className={`celular-ficha__battery is-${tone}`}>
        <span>Batería</span>
        <strong>{battery === null ? 'No disponible' : `${battery} %${data?.charging ? ' · cargando' : ''}`}</strong>
        {battery !== null && <span className="celular-ficha__bar" aria-hidden="true"><i style={{ width: `${battery}%` }} /></span>}
      </div>
      <dl className="celular-ficha__details">
        {diagnosticRows(device, now, latestApk).map((row) => (
          <div key={row.id}>
            <dt><i className={`pi ${row.icon}`} aria-hidden="true" /> {row.label}</dt>
            <dd className={row.value === null ? 'celulares__muted' : `is-${row.tone}`}>{row.value ?? 'No disponible'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
