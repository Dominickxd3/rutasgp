import { useState } from 'react';
import { DateFilter } from '../componentes/DateFilter';
import { WeekCalendar } from '../componentes/WeekCalendar';
import { DispatchOrder } from '../componentes/DispatchOrder';
import { useDispatchBoard } from '../hooks/useDispatchBoard';
import { hoyEnLima, ultimoDia } from '../utilidades/dispatch-format';
import './dispatch.scss';

/** Orden de despacho del día: programa la salida de cada camión y controla si cumplió. */
export function DispatchPage() {
  const [date, setDate] = useState(() => hoyEnLima());
  const { board, error } = useDispatchBoard(date);

  return <section className="dispatch">
    <header className="dispatch-head">
      <div>
        <p className="dispatch-eyebrow">Distribución / Despacho</p>
        <h1>Orden de despacho</h1>
      </div>
      <div className="dispatch-head__actions">
        <DateFilter date={date} onChange={setDate} calendar max={ultimoDia()} />
      </div>
    </header>
    <WeekCalendar date={date} onChange={setDate} />
    {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
    {!board && !error && <p className="dispatch-empty" role="status">Cargando despacho…</p>}
    {board && <DispatchOrder key={date} date={date} orders={board.orders} vehicles={board.vehicles} />}
  </section>;
}
