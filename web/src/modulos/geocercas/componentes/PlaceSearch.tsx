import { useRef, useState, type FormEvent } from 'react';
import './place-search.scss';

import { customerDetail, searchErpCustomers, type ErpCustomer } from '../servicios/client-geofences.service';
import { placeErrorText, searchPlaces, type PlaceResult } from '../servicios/place-search.service';
import type { LocationRow } from '../tipos/location.types';

interface Props {
  rows: LocationRow[];
  disabled?: boolean;
  /** Mostrar clientes del ERP (solo al registrar una ubicación de cliente). */
  includeCustomers: boolean;
  /** Lugar de Google ya elegido: se ocultan los resultados y se puede limpiar. */
  located: string | null;
  onClear: () => void;
  onGoToLocation: (row: LocationRow) => void;
  onGoToPlace: (place: PlaceResult) => void;
  onPickCustomer: (customer: ErpCustomer) => void;
}

type GoogleState = { status: 'idle' } | { status: 'loading' } | { status: 'done'; places: PlaceResult[] } | { status: 'error'; text: string };

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MAX_INTERNAL = 5;

/**
 * Buscador de ubicaciones del módulo de geocercas. Busca primero en lo propio
 * (ubicaciones registradas y clientes del ERP) y solo consulta Google Places al pulsar
 * Enter o «Buscar»: nunca por cada letra escrita.
 */
export function PlaceSearch({ rows, disabled, includeCustomers, located, onClear, onGoToLocation, onGoToPlace, onPickCustomer }: Props) {
  const [query, setQuery] = useState(located ?? '');
  const [searched, setSearched] = useState<string | null>(null);
  const [internal, setInternal] = useState<LocationRow[]>([]);
  const [customers, setCustomers] = useState<ErpCustomer[]>([]);
  const [google, setGoogle] = useState<GoogleState>({ status: 'idle' });
  const abort = useRef<AbortController | null>(null);

  const runGoogle = async (text: string) => {
    setGoogle({ status: 'loading' });
    try {
      setGoogle({ status: 'done', places: await searchPlaces(text) });
    } catch (error) {
      setGoogle({ status: 'error', text: placeErrorText(error) });
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 3 || disabled) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setSearched(text);
    setGoogle({ status: 'idle' });
    const wanted = normalize(text);
    const ownMatches = rows
      .filter((row) => normalize(`${row.name} ${row.subtitle}`).includes(wanted))
      .slice(0, MAX_INTERNAL);
    setInternal(ownMatches);
    let erp: ErpCustomer[] = [];
    if (includeCustomers) {
      erp = await searchErpCustomers(text, controller.signal).catch(() => []);
      if (controller.signal.aborted) return;
    }
    setCustomers(erp.slice(0, MAX_INTERNAL));
    // Sin nada propio, se busca en Google de una vez (la persona ya pulsó Buscar)
    if (ownMatches.length === 0 && erp.length === 0) await runGoogle(text);
  };

  const clear = () => {
    abort.current?.abort();
    setQuery('');
    setSearched(null);
    onClear();
  };

  const hasResults = searched !== null;
  return (
    <div className="place-search">
      <form className="place-search__form" role="search" onSubmit={(event) => void submit(event)}>
        <label className="visually-hidden" htmlFor="place-search-input">Buscar dirección</label>
        <i className="pi pi-search" aria-hidden="true" />
        <input id="place-search-input" type="text" enterKeyHint="search" value={query} disabled={disabled} maxLength={120}
          placeholder="Cliente, dirección o lugar…" autoComplete="off"
          onChange={(event) => setQuery(event.target.value)} />
        {query && (
          <button type="button" className="place-search__clear" aria-label="Limpiar búsqueda" disabled={disabled} onClick={clear}>
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        )}
        {query.trim() !== located && <button type="submit" disabled={disabled || query.trim().length < 3}>Buscar</button>}
      </form>

      {hasResults && (
        <div className="place-search__results" role="status" aria-live="polite">
          {internal.length > 0 && (
            <ResultGroup title="Ubicaciones registradas">
              {internal.map((row) => (
                <button key={row.id} type="button" onClick={() => onGoToLocation(row)}>
                  <i className="pi pi-map-marker" aria-hidden="true" />
                  <span><strong>{row.name}</strong><small>{row.subtitle}</small></span>
                </button>
              ))}
            </ResultGroup>
          )}
          {customers.length > 0 && (
            <ResultGroup title="Clientes del ERP">
              {customers.map((customer) => (
                <button key={customer.id} type="button" onClick={() => onPickCustomer(customer)}>
                  <i className="pi pi-user" aria-hidden="true" />
                  <span><strong>{customer.name}</strong><small>{customerDetail(customer)}. Elige el punto en el mapa</small></span>
                </button>
              ))}
            </ResultGroup>
          )}
          {google.status === 'done' && (
            <ResultGroup title="Google Maps">
              {google.places.length === 0 && <p className="place-search__empty">Google no encontró «{searched}».</p>}
              {google.places.map((place) => (
                <button key={place.id} type="button" 
                  onClick={() => { setQuery(place.name); setSearched(null); onGoToPlace(place); }}>
                  <i className="pi pi-globe" aria-hidden="true" />
                  <span><strong>{place.name}</strong><small>{place.address}</small></span>
                </button>
              ))}
            </ResultGroup>
          )}
          {google.status === 'loading' && <p className="place-search__empty">Buscando en Google Maps…</p>}
          {google.status === 'error' && <p className="place-search__error">{google.text}</p>}
          {google.status === 'idle' && (
            <button type="button" className="place-search__google" disabled={disabled} onClick={() => void runGoogle(searched)}>
              <i className="pi pi-globe" aria-hidden="true" /> Buscar «{searched}» en Google Maps
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ResultGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="place-search__group" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}
