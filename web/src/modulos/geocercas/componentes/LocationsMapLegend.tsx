import { CATEGORY_ICON, CATEGORY_SHORT, type MapStyleCategory, type MapStyles } from '../configuracion/map-styles.config';
import type { LocationCategoryFilter } from '../utilidades/locations.utils';
import './estilos-mapa.scss';

interface Props {
  styles: MapStyles;
  counts: Record<MapStyleCategory, number>;
  category: LocationCategoryFilter;
  onCategoryChange: (category: LocationCategoryFilter) => void;
}

const ORDER: MapStyleCategory[] = ['sede', 'principal', 'directo', 'tercero', 'zona', 'sin_clasificar'];

/**
 * Parte «Ubicaciones» de la leyenda del mapa: color y cantidad por categoría.
 * Tocar una categoría filtra el mapa y la tabla (el mismo filtro de clasificación).
 * Los colores se cambian en Estilos del mapa (menú de configuración del módulo).
 */
export function LocationsMapLegend({ styles, counts, category, onCategoryChange }: Props) {
  // Sedes y las tres clasificaciones siempre; zonas y sin clasificar solo si hay
  const visible = ORDER.filter((item) => ['sede', 'principal', 'directo', 'tercero'].includes(item) || counts[item] > 0);

  return (
    <>
      <ul className="ubicaciones-leyenda">
        {visible.map((item) => {
          const active = category === item;
          const dimmed = category !== 'todas' && !active;
          return (
            <li key={item}>
              <button type="button" aria-pressed={active} className={dimmed ? 'is-dimmed' : undefined}
                title={active ? 'Mostrar todas' : `Mostrar solo ${CATEGORY_SHORT[item].toLowerCase()}`}
                onClick={() => onCategoryChange(active ? 'todas' : item)}>
                <span className="ubicaciones-leyenda__dot" style={{ background: styles[item] }} aria-hidden="true">
                  <i className={CATEGORY_ICON[item]} />
                </span>
                <span>{CATEGORY_SHORT[item]}</span>
                <span className="ubicaciones-leyenda__count">{counts[item]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {category !== 'todas' && (
        <button type="button" className="ubicaciones-leyenda__all" onClick={() => onCategoryChange('todas')}>
          Mostrar todas
        </button>
      )}
    </>
  );
}
