import type { PlaceFilter } from '../utilidades/truck-day.utils';

interface Props {
  counts: { total: number; outside: number; plant: number };
  filter: PlaceFilter;
  onFilterChange: (filter: PlaceFilter) => void;
  /** true mientras aún no se sabe quién está en planta. */
  loading?: boolean;
}

const CARDS: Array<{ value: PlaceFilter; label: string; key: 'total' | 'outside' | 'plant'; tone: string }> = [
  { value: 'all', label: 'Total', key: 'total', tone: '' },
  { value: 'outside', label: 'Fuera de planta', key: 'outside', tone: 'trips-summary__value--outside' },
  { value: 'plant', label: 'En planta', key: 'plant', tone: 'trips-summary__value--plant' },
];

/** Contadores de camiones que también sirven de filtro: Todos, Fuera de planta, En planta. */
export function TripsSummaryCards({ counts, filter, onFilterChange, loading = false }: Props) {
  return (
    <div className="trips-summary" role="group" aria-label="Filtrar camiones por ubicación">
      {CARDS.map((card) => (
        <button
          key={card.value}
          type="button"
          className={`trips-summary__card ${filter === card.value ? 'is-active' : ''}`}
          aria-pressed={filter === card.value}
          onClick={() => onFilterChange(card.value)}
        >
          <span className="trips-summary__label">{card.label}</span>
          <strong className={`trips-summary__value ${card.tone}`}>{loading ? '–' : counts[card.key]}</strong>
        </button>
      ))}
    </div>
  );
}
