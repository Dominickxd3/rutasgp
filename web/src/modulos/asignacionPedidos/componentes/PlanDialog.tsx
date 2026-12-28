import { useState } from 'react';
import { notifyError, notifySuccess } from '../../../compartido/alertas/alerts.store';
import { savePlan } from '../servicios/trasbordos.service';
import type { Order } from '../tipos/dispatch.types';
import type { TransferPlan } from '../tipos/trasbordo.types';
import { clientOf, routeLabel } from '../utilidades/order-labels';
import { previstoDe } from '../utilidades/trasbordos';
import { FloatingWindow } from './FloatingWindow';
import './deliveries.scss';
import './transfers.scss';

const OPTIONS: Array<[TransferPlan['to'], string, string]> = [
  ['CLIENTE', 'El camión del cliente', 'Se encuentran en un punto y el cliente se lo lleva'],
  ['AGENCIA', 'Una agencia', 'Los envía a provincia'],
  ['NINGUNO', 'Nadie: reparto normal', 'El camión los lleva hasta el local'],
];

/** Antes de salir: qué pedidos no van al local, sino al camión del cliente o a una agencia. El chofer lo ve en la app. */
export function PlanDialog({ plate, orders, plans, onSaved, onClose }: { plate: string; orders: Order[]; plans: TransferPlan[]; onSaved: () => void; onClose: () => void }) {
  const [selected, setSelected] = useState(() => orders.filter(order => previstoDe(order, plans)).map(({ id_pedido: id }) => id));
  const first = plans.find(({ orderId, to }) => selected.includes(orderId) && to !== 'NINGUNO');
  const [to, setTo] = useState<TransferPlan['to']>(first?.to ?? 'CLIENTE');
  const [agency, setAgency] = useState(first?.agency ?? '');
  const [place, setPlace] = useState(first?.place ?? '');
  const [saving, setSaving] = useState(false);
  const label = (order: Order) => {
    const plan = previstoDe(order, plans);
    return !plan ? null : (plan.to === 'AGENCIA' ? 'Agencia ' + (plan.agency ?? '') : plan.to === 'CLIENTE' ? 'Camión del cliente' : 'Por su ruta, sin punto').trim() + (plan.place ? ' · ' + plan.place : '');
  };
  const incomplete = !selected.length || (to === 'AGENCIA' && !agency.trim()) || (to !== 'NINGUNO' && !place.trim());

  async function save() {
    setSaving(true);
    try {
      await savePlan(selected, { to, agency: to === 'AGENCIA' ? agency.trim() : null, place: to === 'NINGUNO' ? null : place.trim() });
      notifySuccess(to === 'NINGUNO' ? 'Reparto normal' : 'Trasbordo programado', `${selected.length === 1 ? '1 pedido' : selected.length + ' pedidos'}: ${to === 'NINGUNO' ? 'el camión los lleva hasta el local' : to === 'AGENCIA' ? 'los recibe ' + agency.trim() : 'los recibe el camión del cliente'}.`);
      onSaved();
      onClose();
    } catch (failure) {
      notifyError('No se guardó', (failure as Error).message);
      setSaving(false);
    }
  }

  return <FloatingWindow title="Programar trasbordo" subtitle={plate} icon="pi pi-arrow-right-arrow-left" className="transfer-window" onClose={onClose}
    footer={<button type="button" className="dispatch-btn dispatch-btn--primary" disabled={saving || incomplete}
      title={incomplete ? 'Marca los pedidos y completa los datos' : undefined} onClick={() => void save()}>{saving ? 'Guardando…' : `Guardar${selected.length ? ` (${selected.length})` : ''}`}</button>}>
    <div className="dispatch-trip transfer-form">
      <p className="transfer-explain"><i className="pi pi-info-circle" aria-hidden="true" /><span>Es solo un aviso: los pedidos siguen en {plate}. Cuando ya se entregue la mercadería, usa <strong>Registrar trasbordo</strong>.</span></p>
      <section><h3>1. ¿Qué pedidos no entregará {plate} en el local?</h3>
        <ul className="transfer-orders">{orders.map(order => <li key={order.id_pedido}><label>
          <input type="checkbox" checked={selected.includes(order.id_pedido)} disabled={saving}
            onChange={() => setSelected(selected.includes(order.id_pedido) ? selected.filter(id => id !== order.id_pedido) : [...selected, order.id_pedido])} />
          <span><strong>{clientOf(order)}</strong><small>#{order.numero.trim()} · {routeLabel(order)}</small>{label(order) && <small className="transfer-planned">{label(order)}</small>}</span></label></li>)}</ul></section>
      <section><h3>2. ¿Quién los recibirá?</h3>
        <div className="transfer-types" role="radiogroup" aria-label="Quién los recibirá">{OPTIONS.map(([key, name, detail]) => <label key={key} className={to === key ? 'is-selected' : ''}>
          <input type="radio" name="previsto" checked={to === key} disabled={saving} onChange={() => setTo(key)} /><span><strong>{name}</strong><small>{detail}</small></span></label>)}</div>
        {to === 'AGENCIA' && <label>Agencia<input type="text" maxLength={150} value={agency} disabled={saving} onChange={event => setAgency(event.target.value)} /></label>}
        {to !== 'NINGUNO' && <label>¿Dónde se encuentran?<input type="text" maxLength={250} value={place} disabled={saving} placeholder="Ej. dirección o referencia" onChange={event => setPlace(event.target.value)} />
          <small>El chofer lo verá en la app en lugar de la dirección del cliente.</small></label>}</section>
    </div>
  </FloatingWindow>;
}
