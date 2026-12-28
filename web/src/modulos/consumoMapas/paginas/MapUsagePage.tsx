import { useEffect, useState } from 'react';
import type { ServicioMapa } from '../../../compartido/mapas/consumo';
import { KeyForm } from '../componentes/KeyForm';
import { type Consumption, fetchConsumption } from '../servicios/consumo.service';
import './map-usage.scss';

const SERVICE: Record<ServicioMapa, [string, string]> = {
  MAPA: ['Mapas', 'Cada vez que se abre el mapa'],
  TEXTO: ['Buscar un lugar', 'En Geocercas'],
  CERCANAS: ['Dirección del marcador', 'Al ubicar una geocerca'],
};
const ORDER = Object.keys(SERVICE) as ServicioMapa[];
/** Desde aquí conviene cuidar lo que queda. */
const LOW = 0.8;
const REFRESH_MS = 60_000;
const QUOTAS = 'https://console.cloud.google.com/google/maps-apis/quotas';
const TIME = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' });
const n = (value: number) => value.toLocaleString('es-PE');

export function MapUsagePage() {
  const [data, setData] = useState<Consumption | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchConsumption(controller.signal).then(result => { setData(result); setError(''); },
      failure => { if (!controller.signal.aborted) setError((failure as Error).message); });
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);

  const over = data?.services.some(({ month, freeMonth }) => month >= freeMonth);
  const rejected = data?.services.some(({ rejectedToday }) => rejectedToday > 0);
  const low = data?.services.some(({ month, freeMonth }) => month >= freeMonth * LOW);
  const [tone, status] = rejected ? ['bad', 'Google rechazó consultas hoy'] : over ? ['bad', 'Pasó lo gratis del mes']
    : low ? ['low', 'Queda poco de lo gratis'] : ['ok', 'Dentro de lo gratis'];

  return <div className="mapuse">
    <header className="mapuse__head">
      <div><h1>Consumo de mapas</h1>
        {data && <p>Google empieza a contar el día siguiente a las {TIME.format(new Date(data.renewsAt))}</p>}</div>
      {data?.ready && <span className={'mapuse__status is-' + tone} role="status">{status}</span>}
    </header>
    {error && <p className="mapuse__error" role="alert">{error}</p>}
    {!data && !error && <p className="mapuse__note" role="status">Cargando el consumo…</p>}
    {data && !data.ready && <p className="mapuse__error" role="status">Falta activar esta pantalla: ejecute en la base el script 050_consumo_google.sql. Hasta entonces no se cuenta el consumo.</p>}
    {data?.ready && <section className="mapuse__section">
      <h2>Consultas a Google</h2>
      <table className="mapuse__table">
        <thead><tr><th scope="col">Servicio</th><th scope="col">Hoy</th><th scope="col">Este mes</th><th scope="col">Rechazadas hoy</th></tr></thead>
        <tbody>{data.services.map(({ service, today, month, freeMonth, rejectedToday }) => <tr key={service}>
          <th scope="row">{SERVICE[service][0]}<small>{SERVICE[service][1]}</small></th>
          <td data-label="Hoy">{n(today)}</td>
          <td data-label="Este mes"><span className={'mapuse__bar is-' + (month >= freeMonth ? 'bad' : month >= freeMonth * LOW ? 'low' : 'ok')}>
            <span><strong>{n(month)}</strong> de {n(freeMonth)} gratis</span>
            <progress max={freeMonth} value={Math.min(month, freeMonth)} aria-hidden="true" /></span></td>
          <td data-label="Rechazadas hoy">{n(rejectedToday)}</td>
        </tr>)}</tbody>
      </table>
      <p className="mapuse__note">Cuenta solo lo consultado desde esta web. Si GP Comercial u otro sistema usa la misma clave, comparten lo gratis: el total está
        en <a href={QUOTAS} target="_blank" rel="noreferrer">Google Cloud</a>.</p>
    </section>}
    {data && <KeyForm current={data.key} ready={data.ready} />}
    {data?.ready && <section className="mapuse__section">
      <h2>Últimos 31 días</h2>
      {data.days.length === 0 ? <p className="mapuse__note">Todavía no hay consultas registradas.</p> : <table className="mapuse__table">
        <thead><tr><th scope="col">Día</th>{ORDER.map(service => <th key={service} scope="col">{SERVICE[service][0]}</th>)}<th scope="col">Total</th></tr></thead>
        <tbody>{data.days.map(day => <tr key={day.date}>
          <th scope="row">{DAY.format(new Date(day.date))}{day.rejected > 0 && <small>{day.rejected === 1 ? '1 rechazada' : `${n(day.rejected)} rechazadas`}</small>}</th>
          {ORDER.map(service => <td key={service} data-label={SERVICE[service][0]}>{n(day.services[service] ?? 0)}</td>)}
          <td data-label="Total"><strong>{n(day.total)}</strong></td>
        </tr>)}</tbody>
      </table>}
    </section>}
  </div>;
}
