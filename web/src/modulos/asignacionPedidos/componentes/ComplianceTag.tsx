import type { Cumplimiento } from '../utilidades/cumplimiento';

const TONE = { ok: 'dispatch-tag--loaded', late: 'dispatch-tag--pending', neutral: 'dispatch-tag--muted' };

/** Hora real que marcó la geocerca y cómo queda frente a la prevista. */
export function ComplianceTag({ time, label, tone }: { time: string | null; label: string | null; tone: Cumplimiento['tone'] }) {
  return <>{time ?? (label ? null : '—')} {label && <span className={'dispatch-tag ' + TONE[tone]}>{label}</span>}</>;
}
