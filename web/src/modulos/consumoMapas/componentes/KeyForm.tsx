import { type FormEvent, useState } from 'react';
import { notifySuccess } from '../../../compartido/alertas/alerts.store';
import { type Consumption, saveKey } from '../servicios/consumo.service';
import { probarClave } from '../servicios/probar-clave';

/** Google no admite cambiar de clave en una página abierta: hay que cargarla otra vez. */
const RECARGAR_MS = 1_500;
const FECHA = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });

export function KeyForm({ current, ready }: { current: Consumption['key']; ready: boolean }) {
  const [key, setKey] = useState('');
  const [step, setStep] = useState<'probando' | 'guardando' | null>(null);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = key.trim();
    if (!/^[A-Za-z0-9_.-]{30,120}$/.test(next)) { setError('Esa no parece una clave de Google Maps. Cópiala completa, sin espacios.'); return; }
    if (next === window.__GP_MAPA__?.googleMapsKey) { setError('Es la misma clave que ya está en uso.'); return; }
    setError('');
    try {
      setStep('probando');
      await probarClave(next);
      setStep('guardando');
      await saveKey(next);
      setKey('');
      notifySuccess('Clave de Google Maps cambiada', 'La página se vuelve a cargar para usarla.');
      window.setTimeout(() => window.location.reload(), RECARGAR_MS);
    } catch (failure) {
      setError((failure as Error).message);
      setStep(null);
    }
  }

  return <section className="mapuse__section" aria-labelledby="mapuse-clave">
    <h2 id="mapuse-clave">Clave de Google Maps</h2>
    <p>En uso: <strong>{current.endsWith ? `termina en ${current.endsWith}` : 'ninguna en este servidor'}</strong>
      {current.lastChange && <> · Cambiada por {current.lastChange.by} el {FECHA.format(new Date(current.lastChange.at))}</>}</p>
    <form className="mapuse__form" onSubmit={event => void submit(event)}>
      <label htmlFor="mapuse-key">Clave nueva</label>
      <div>
        <input id="mapuse-key" type="password" value={key} maxLength={130} required disabled={!ready || step !== null} autoComplete="new-password" autoCapitalize="none"
          spellCheck={false} onChange={event => setKey(event.target.value)} />
        <button type="submit" className="mapuse__button" disabled={!ready || step !== null}>
          {step === 'probando' ? 'Probando con Google…' : step === 'guardando' ? 'Guardando…' : 'Probar y guardar'}</button>
      </div>
    </form>
    {error && <p className="mapuse__error" role="alert">{error}</p>}
    <p className="mapuse__note">Se prueba con Google antes de guardarla. Si no funciona, sigue la actual. Quien tenga la web abierta usará la nueva al recargar.</p>
  </section>;
}
