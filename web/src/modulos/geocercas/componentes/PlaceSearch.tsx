import { useRef, useState, type FormEvent } from 'react';
import './place-search.scss';

import { placeErrorText, searchPlaces, type PlaceResult } from '../servicios/place-search.service';

interface Props {
  disabled?: boolean;
  /** Lugar de Google ya elegido: se ocultan los resultados y se puede limpiar. */
  located: string | null;
  onClear: () => void;
  onGoToPlace: (place: PlaceResult) => void;
}

type GoogleState = { status: 'loading' } | { status: 'done'; places: PlaceResult[] } | { status: 'error'; text: string };

/**
 * Busca direcciones y lugares en Google. Consulta solo al pulsar Enter o «Buscar», nunca por
 * cada letra escrita. El cliente se elige aparte, en el campo «Cliente».
 */
export function PlaceSearch({ disabled, located, onClear, onGoToPlace }: Props) {
  const [query, setQuery] = useState(located ?? '');
  const [searched, setSearched] = useState<string | null>(null);
  const [google, setGoogle] = useState<GoogleState>({ status: 'loading' });
  /** Solo cuenta la última búsqueda: una respuesta atrasada no la reemplaza. */
  const latest = useRef(0);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 3 || disabled) return;
    const turn = ++latest.current;
    setSearched(text);
    setGoogle({ status: 'loading' });
    let next: GoogleState;
    try {
      next = { status: 'done', places: await searchPlaces(text) };
    } catch (error) {
      next = { status: 'error', text: placeErrorText(error) };
    }
    if (turn === latest.current) setGoogle(next);
  };

  const clear = () => {
    latest.current += 1;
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
          placeholder="Dirección o lugar…" autoComplete="off"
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
