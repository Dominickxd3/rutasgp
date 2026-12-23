import { useEffect, useRef, useState, type FormEvent } from 'react';
import { askConfirmation, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { fetchStaff, removeDeparture, saveDeparture } from '../servicios/schedule.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';
import type { Departure, Person, Staff } from '../tipos/schedule.types';
import { estadoSalida } from '../utilidades/estado-salida';
import { clientOf, kg, previousKg, routeLabel, totalKg } from '../utilidades/order-labels';
import { PersonPicker } from './PersonPicker';
import { TruckPicker } from './TruckPicker';

const CLOSE_MS = 180;

/** Hora, chofer y auxiliar de un camión. Sus pedidos son los que ya tiene asignados. */
export function DepartureDialog({ date, vehicleId, departures, vehicles, ordersOf, ready, returnReady, onSaved, onClose }: {
  date: string; vehicleId: number | null; departures: Departure[]; vehicles: Vehicle[]; ordersOf: (vehicleId: number) => Order[];
  ready: boolean; returnReady: boolean; onSaved: () => void; onClose: () => void;
}) {
  const [saved] = useState(() => departures.find(item => item.vehicleId === vehicleId));
  const [truck, setTruck] = useState(vehicleId);
  const [time, setTime] = useState(saved?.time ?? '');
  const [back, setBack] = useState(saved?.returnTime ?? '');
  const [driver, setDriver] = useState<Person | undefined>(saved?.driver);
  const [assistant, setAssistant] = useState<Person | undefined>(saved?.assistant ?? undefined);
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let active = true;
    fetchStaff().then(people => { if (active) setStaff(people); }, (failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; clearTimeout(leaving.current); };
  }, []);
  function close() {
    if (leaving.current) return;
    leaving.current = setTimeout(onClose, CLOSE_MS);
    dialog.current?.close();
  }

  const vehicle = vehicles.find(item => item.id_vehiculo === truck);
  const plate = vehicle?.placa ?? saved?.plate ?? '';
  const load = truck === null ? [] : ordersOf(truck);
  const others = departures.filter(item => item.vehicleId !== truck);
  const available = vehicles.filter(item => item.activo && !item.placa.toUpperCase().startsWith('CEL-') && !others.some(other => other.vehicleId === item.id_vehiculo));
  /** Placa del otro camión donde ya está esa persona ese día. */
  const busyIn = (id: number) => others.find(item => item.driver.id === id || item.assistant?.id === id)?.plate;
  const note = ({ id }: Person) => busyIn(id) && 'Ya en ' + busyIn(id);
  const people = (role: Staff['role']) => (staff ?? []).filter(person => person.role === role);
  const repeated = [driver, assistant].flatMap(person => person && busyIn(person.id) ? [{ name: person.name, plate: busyIn(person.id) }] : []);
  const clients = new Set(load.map(order => order.id_cliente)).size;
  const complete = truck !== null && Boolean(time) && Boolean(driver);
  const status = estadoSalida(saved);

  async function run(action: () => Promise<void>, done: string) {
    setSaving(true);
    setError('');
    try {
      await action();
      notifySuccess(done, plate + (time ? ' · ' + time : ''));
      onSaved();
      close();
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (truck === null || !time || !driver) return;
    if (back === time) return setError('La hora de retorno debe ser distinta de la de salida.');
    void run(() => saveDeparture({ date, vehicleId: truck, time, returnTime: back || null, driverId: driver.id, assistantId: assistant?.id ?? null }),
      saved ? 'Salida actualizada' : 'Salida programada');
  }
  async function remove() {
    if (truck === null || !(await askConfirmation({ danger: true, title: `¿Quitar ${plate} de la orden?`, confirmLabel: 'Sí, quitar',
      text: 'El camión conserva sus pedidos; solo se quita su hora, chofer y auxiliar.' }))) return;
    void run(() => removeDeparture(date, truck), 'Salida quitada');
  }

  return <dialog ref={dialog} className="dispatch-dialog dispatch-dialog--form" aria-labelledby="programar-despacho" onClose={close}
    onCancel={event => { event.preventDefault(); close(); }}>
    <form className="dispatch-dialog__box" onSubmit={submit}>
      <header className="dispatch-form__head">
        <span className="dispatch-dialog__icon"><i className="pi pi-truck" aria-hidden="true" /></span>
        <div><h2 id="programar-despacho">Programar despacho</h2><p>{plate ? 'Vehículo ' + plate : 'Elige el vehículo'}</p></div>
        <span className={'dispatch-tag ' + (status.complete ? 'dispatch-tag--loaded' : 'dispatch-tag--pending')}>{status.label}</span>
        <button type="button" className="dispatch-dialog__close" aria-label="Cerrar" onClick={close}><i className="pi pi-times" aria-hidden="true" /></button>
      </header>
      <div className="dispatch-form__body">
        <section className="dispatch-form__fields">
          <h3>Programación</h3>
          {vehicleId === null && <div className="dispatch-form__field"><span>Vehículo</span>
            <TruckPicker vehicles={available} value={vehicle} placeholder="Elegir camión" disabled={saving}
              onChange={item => setTruck(item?.id_vehiculo ?? null)} /></div>}
          <label>Fecha de salida<input type="date" value={date} readOnly title="Se cambia arriba, en la fecha de la pantalla" /></label>
          <label>Hora de salida<input type="time" required value={time} disabled={saving} onChange={event => setTime(event.target.value)} /></label>
          <label>Retorno estimado<input type="time" value={back} disabled={saving || !returnReady} aria-describedby="retorno-ayuda" onChange={event => setBack(event.target.value)} />
            <small id="retorno-ayuda">{!returnReady ? 'Todavía no está activado en la base de datos.'
              : back && time && back < time ? 'Regresa al día siguiente.' : 'Opcional. La hora real la marca el GPS al llegar a planta.'}</small></label>
          <hr />
          <PersonPicker label="Chofer asignado" placeholder={staff || error ? 'Escribe el nombre del chofer' : 'Cargando…'} people={people('chofer')}
            value={driver} disabled={saving || !staff} note={note} onChange={setDriver} />
          <PersonPicker label="Auxiliar asignado" placeholder={staff || error ? 'Escribe el nombre del auxiliar' : 'Cargando…'} people={people('auxiliar')}
            value={assistant} disabled={saving || !staff} note={note} onChange={setAssistant} />
          {repeated.map(person => <p key={person.name} className="dispatch-form__warn" role="status">{person.name} ya está en {person.plate} ese día. Puedes guardarlo si hará los dos viajes.</p>)}
        </section>
        <section className="dispatch-form__load">
          <h3>Carga asignada</h3>
          <dl>
            <div><dd>{load.length}</dd><dt>{load.length === 1 ? 'Pedido' : 'Pedidos'}</dt></div>
            <div><dd>{clients}</dd><dt>{clients === 1 ? 'Cliente' : 'Clientes'}</dt></div>
            <div><dd>{totalKg(load)}</dd><dt>Peso neto</dt></div>
          </dl>
          {load.length > 0 ? <ul>{load.map(order => <li key={order.id_pedido}>
            <span><strong>{clientOf(order)}</strong><small>#{order.numero.trim()} · {routeLabel(order)}</small></span>
            <span className="dispatch-num"><strong>{kg(order.peso_neto)}</strong>
              {previousKg(order) && <small className="dispatch-changed" title="El peso cambió en el ERP después de cargarlo">Antes {previousKg(order)}</small>}</span>
          </li>)}</ul> : <p className="dispatch-empty">{truck === null ? 'Elige un vehículo para ver sus pedidos.' : 'Este vehículo no lleva pedidos de esta fecha.'}</p>}
        </section>
      </div>
      {error && <p className="dispatch-message dispatch-message--error" role="alert">{error}</p>}
      <footer className="dispatch-form__foot">
        <i className="pi pi-clock" aria-hidden="true" />
        <p role="status"><strong>{time ? 'Salida ' + time + (back ? ' · Retorno ' + back : '') : 'Horario pendiente'}</strong>
          <span>{driver?.name ?? 'Sin chofer'} · {assistant?.name ?? 'Sin auxiliar'}</span></p>
        {saved && <button type="button" className="dispatch-btn dispatch-btn--link" disabled={saving || !ready} onClick={() => void remove()}>Quitar de la orden</button>}
        <button type="submit" className="dispatch-btn dispatch-btn--primary" disabled={saving || !ready || !complete}
          title={!ready ? 'Falta activar las órdenes de despacho en la base' : complete ? undefined : 'Completa vehículo, hora y chofer'}>
          {saving ? 'Guardando…' : saved ? 'Guardar cambios' : 'Programar despacho'}</button>
      </footer>
    </form>
  </dialog>;
}
