import { useMemo, useState } from 'react';
import type { FleetFilter, FleetUnit } from '../tipos/fleet.types';
import { getUnitStatus } from '../utilidades/unit-status.utils';

export function useFleetFilters(units: FleetUnit[]) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FleetFilter>('all');

  const filteredUnits = useMemo(() => {
    const term = search.trim().toLowerCase();

    return units.filter((unit) => {
      const matchesFilter =
        filter === 'all' || getUnitStatus(unit) === filter;

      const matchesSearch =
        term.length === 0 ||
        unit.placa.toLowerCase().includes(term) ||
        (unit.cliente?.toLowerCase().includes(term) ?? false) ||
        unit.idUnidad.toLowerCase().includes(term);

      return matchesFilter && matchesSearch;
    });
  }, [units, search, filter]);

  return { search, setSearch, filter, setFilter, filteredUnits };
}
