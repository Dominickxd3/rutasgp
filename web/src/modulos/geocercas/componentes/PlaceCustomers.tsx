import { useEffect, useRef, useState } from 'react';
import { AutoComplete } from 'primereact/autocomplete';

import { CLASSIFICATION_LABEL } from '../configuracion/map-styles.config';
import { searchErpCustomers, type ErpCustomer } from '../servicios/client-geofences.service';
import type { PlaceCustomer } from '../tipos/geofence.types';

const MAX_CUSTOMERS = 100;

/** Resultado de la lista: el nombre y, si el ERP lo tiene, su tipo. */
export const customerOption = (customer: ErpCustomer) => (
  <span className="geo-customer">
    <strong>{customer.name}</strong>
    {customer.classification && <small>{CLASSIFICATION_LABEL[customer.classification]}</small>}
  </span>
);

/** Búsqueda en el ERP; cada tecla cancela la consulta anterior. */
export function useCustomerSearch() {
  const [suggestions, setSuggestions] = useState<ErpCustomer[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const search = (query: string) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    searchErpCustomers(query, controller.signal).then(setSuggestions)
      .catch(() => { if (!controller.signal.aborted) setSuggestions([]); });
  };
  return { suggestions, search };
}

interface Props {
  mainId: number;
  customers: PlaceCustomer[];
  disabled: boolean;
  onChange: (customers: PlaceCustomer[]) => void;
}

/** Los demás clientes que se atienden en el mismo lugar, como un mercado. */
export function PlaceCustomers({ mainId, customers, disabled, onChange }: Props) {
  const { suggestions, search } = useCustomerSearch();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const taken = new Set([mainId, ...customers.map((customer) => customer.id)]);

  return (
    <div className="geo-others">
      {customers.length > 0 && (
        <ul aria-label="Otros clientes en este lugar">
          {customers.map((customer) => (
            <li key={customer.id}>
              <span><strong>{customer.name}</strong>
                <small className={customer.annulled ? 'is-void' : undefined}>
                  {customer.annulled ? 'Anulado en el ERP' : customer.classification ? CLASSIFICATION_LABEL[customer.classification] : 'Sin clasificar'}
                </small></span>
              <button type="button" disabled={disabled} aria-label={`Quitar a ${customer.name}`} title="Quitar de este lugar"
                onClick={() => onChange(customers.filter((item) => item.id !== customer.id))}>
                <i className="pi pi-times" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open || customers.length > 0 ? (
        <AutoComplete value={text} suggestions={suggestions.filter((item) => !taken.has(item.id))} field="name" delay={300} minLength={3}
          disabled={disabled || customers.length >= MAX_CUSTOMERS} placeholder="Agregar otro cliente…" aria-label="Agregar otro cliente de este lugar"
          showEmptyMessage emptyMessage="No está en el ERP o ya está en este lugar." itemTemplate={customerOption}
          completeMethod={(event) => search(event.query)}
          onChange={(event) => {
            const next = event.value as string | ErpCustomer | null;
            if (!next || typeof next === 'string') { setText(next ?? ''); return; }
            setText('');
            onChange([...customers, { id: next.id, name: next.name, classification: next.classification ?? null }]);
          }} />
      ) : (
        <button type="button" className="ubicaciones__link" disabled={disabled} onClick={() => setOpen(true)}>
          + Hay más clientes en este mismo lugar
        </button>
      )}
    </div>
  );
}
