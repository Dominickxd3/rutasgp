import { formatTime } from '../utilidades/trips-format.utils';
import type { CyclePhase, TruckDay } from '../utilidades/truck-day.utils';

type StepState = 'done' | 'current' | 'pending';

/** Índice del paso actual: 0 en planta, 1 salida, 2 en recorrido, 3 retorno. */
const CURRENT: Record<CyclePhase, number> = { EN_PLANTA: 0, EN_RECORRIDO: 2, RETORNO: 3 };

/**
 * Ciclo operativo del camión respecto a la geocerca de planta:
 * en planta → salida → en recorrido → retorno. Muestra los datos del último recorrido.
 */
export function PlantCycleSteps({ day }: { day: TruckDay }) {
  const latest = day.trips[0]?.trip;
  const current = CURRENT[day.phase];
  const km = latest ? ((latest.distanciaObservadaM ?? 0) / 1000).toFixed(1) : null;
  const steps = [
    { icon: 'pi-building', label: 'En planta', detail: day.sedeName ?? 'Dentro de geocerca' },
    { icon: 'pi-sign-out', label: 'Salida', detail: latest ? formatTime(latest.fechaInicioUtc) : 'Sin salida' },
    { icon: 'pi-truck', label: 'En recorrido', detail: latest ? `${km} km · ${latest.cantidadParadas} paradas` : '—' },
    { icon: 'pi-sign-in', label: 'Retorno', detail: latest?.fechaFinUtc ? formatTime(latest.fechaFinUtc) : '—' },
  ];
  const stateOf = (index: number): StepState => {
    // El retorno cierra el ciclo: se muestra completo, no «en curso»
    if (day.phase === 'RETORNO') return 'done';
    return index < current ? 'done' : index === current ? 'current' : 'pending';
  };

  return (
    <ol className="plant-cycle" aria-label="Ciclo en planta">
      {steps.map((step, index) => (
        <li
          key={step.label}
          className={`plant-cycle__step plant-cycle__step--${stateOf(index)}`}
          aria-current={stateOf(index) === 'current' ? 'step' : undefined}
        >
          <span className="plant-cycle__icon"><i className={`pi ${step.icon}`} aria-hidden="true" /></span>
          <strong>{step.label}</strong>
          <span className="plant-cycle__detail" title={step.detail}>{step.detail}</span>
        </li>
      ))}
    </ol>
  );
}
