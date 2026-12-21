import { formatMoment } from '../utilidades/device-format';
import type { TimelineEntry } from '../utilidades/device-timeline';

/** `entries` null = todavía cargando. */
export function TimelineList({ entries, error }: { entries: TimelineEntry[] | null; error: string | null }) {
  if (error) return <p className="celulares__error" role="alert">{error}</p>;
  if (!entries) return <p className="celulares__muted" role="status">Cargando…</p>;
  if (!entries.length) return <p className="celulares__muted">Sin actividad registrada.</p>;
  return (
    <ul className="celular-ficha__timeline">
      {entries.map((entry) => (
        <li key={`${entry.at}-${entry.label}`} className={entry.warn ? 'is-warn' : undefined}>
          <i className={`pi ${entry.icon}`} aria-hidden="true" />
          <span><strong>{entry.label}</strong>{entry.detail && <small>{entry.detail}</small>}</span>
          <time dateTime={entry.at}>{formatMoment(entry.at)}</time>
        </li>
      ))}
    </ul>
  );
}
