import { useEffect, useMemo, useRef, useState } from 'react';

import type { HistoryVisualization } from '../../historial/tipos/history.types';
import { tripFocus, useTripFocus } from '../hooks/tripFocus.store';
import type { TripRecord } from '../tipos/trip.types';
import { tripStatusLabel } from '../utilidades/trip-status.utils';
import { formatDuration, formatTime } from '../utilidades/trips-format.utils';
import {
  buildTimeline, inGap, PLAYBACK_SPEEDS, stopAt, timelinePercent, TRIP_SECONDS_PER_SECOND, type PlaybackSpeed,
} from '../utilidades/trip-playback';
import './trip-player.scss';

interface TripPlayerProps {
  trip: TripRecord;
  history: HistoryVisualization | null;
  /** Velocidad actual del camión si el recorrido sigue en curso. */
  liveSpeed: number | null;
  phoneCoverage: { withPhonePct: number; coveredCuts: number; cuts: number } | null;
  following: boolean;
  onToggleFollow: () => void;
  onFitRoute: () => void;
  onClose: () => void;
}

const STEP_MS = 5 * 60_000;
const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
const day = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Reproductor del recorrido bajo el mapa: recorre las posiciones GPS guardadas,
 * marca paradas e intervalos sin señal y se puede plegar para ver más mapa.
 */
export function TripPlayer({
  trip, history, liveSpeed, phoneCoverage, following, onToggleFollow, onFitRoute, onClose,
}: TripPlayerProps) {
  const { playTime, stop: selectedStop } = useTripFocus();
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [collapsed, setCollapsed] = useState(false);
  const timeline = useMemo(() => (history ? buildTimeline(history.result) : null), [history]);
  const timeRef = useRef<number | null>(null);
  timeRef.current = playTime;

  // Otro recorrido: el reproductor vuelve al inicio
  useEffect(() => {
    setPlaying(false);
    tripFocus.reset();
    return () => tripFocus.reset();
  }, [trip.idRecorrido]);

  useEffect(() => {
    if (!playing || !timeline) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const elapsed = now - previous;
      previous = now;
      const current = timeRef.current ?? timeline.start;
      const next = Math.min(timeline.end, current + elapsed * speed * TRIP_SECONDS_PER_SECOND);
      tripFocus.setPlayTime(next);
      if (next >= timeline.end) { setPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, timeline]);

  const current = playTime ?? timeline?.start ?? null;
  const seek = (t: number) => {
    if (!timeline) return;
    tripFocus.setPlayTime(Math.min(timeline.end, Math.max(timeline.start, t)));
  };
  const togglePlay = () => {
    if (!timeline) return;
    if (!playing && (playTime === null || playTime >= timeline.end)) tripFocus.setPlayTime(timeline.start);
    setPlaying((value) => !value);
  };

  const active = trip.estado === 'EN_CURSO';
  const status = active ? 'En curso' : trip.cantidadGaps > 0 ? 'Con cortes GPS' : tripStatusLabel(trip.estado);
  const statusTone = active ? 'is-active' : trip.cantidadGaps > 0 ? 'is-warn' : '';
  const noSignal = timeline && current !== null && inGap(timeline, current);
  const stopNow = timeline && current !== null ? stopAt(timeline, current) : null;
  const km = ((trip.distanciaObservadaM ?? 0) / 1000).toFixed(1);

  const controls = (
    <div className="trip-player__controls">
      {!collapsed && (
        <button type="button" onClick={() => { setPlaying(false); tripFocus.setPlayTime(timeline?.start ?? null); }}
          disabled={!timeline} aria-label="Ir al inicio" title="Ir al inicio">
          <i className="pi pi-step-backward" aria-hidden="true" />
        </button>
      )}
      {!collapsed && (
        <button type="button" onClick={() => current !== null && seek(current - STEP_MS)} disabled={!timeline}
          aria-label="Retroceder 5 minutos" title="Retroceder 5 minutos">
          <i className="pi pi-backward" aria-hidden="true" />
        </button>
      )}
      <button type="button" className="trip-player__play" onClick={togglePlay} disabled={!timeline}
        aria-label={playing ? 'Pausar' : 'Reproducir'} title={playing ? 'Pausar' : 'Reproducir'}>
        <i className={`pi ${playing ? 'pi-pause' : 'pi-play'}`} aria-hidden="true" />
      </button>
      {!collapsed && (
        <button type="button" onClick={() => current !== null && seek(current + STEP_MS)} disabled={!timeline}
          aria-label="Adelantar 5 minutos" title="Adelantar 5 minutos">
          <i className="pi pi-forward" aria-hidden="true" />
        </button>
      )}
      <span className="trip-player__time" aria-live="off">{current !== null ? clock.format(current) : '--:--'}</span>
      {noSignal && <span className="trip-player__chip trip-player__chip--gap">Sin señal GPS</span>}
      {!noSignal && stopNow && <span className="trip-player__chip trip-player__chip--stop">Parada {String(stopNow).padStart(2, '0')}</span>}
      {!collapsed && (
        <label className="trip-player__speed">
          <select value={speed} onChange={(event) => setSpeed(Number(event.target.value) as PlaybackSpeed)}
            aria-label="Velocidad de reproducción">
            {PLAYBACK_SPEEDS.map((value) => <option key={value} value={value}>{value}x</option>)}
          </select>
        </label>
      )}
    </div>
  );

  return (
    <section className={`trip-player ${collapsed ? 'is-collapsed' : ''}`} aria-label={`Recorrido de ${trip.placa}`}>
      <header className="trip-player__head">
        <span className="trip-player__icon" aria-hidden="true"><i className="pi pi-truck" /></span>
        <div className="trip-player__title">
          <strong>{trip.placa}</strong>
          {!collapsed && <span>{day.format(new Date(trip.fechaInicioUtc))} · {trip.sedeNombre ?? 'Recorrido'}</span>}
        </div>
        {collapsed ? controls : <span className={`trip-player__status ${statusTone}`}>{status}</span>}
        <div className="trip-player__actions">
          {active && (
            <button type="button" className={following ? 'is-on' : ''} onClick={onToggleFollow}
              aria-pressed={following} title={following ? 'Siguiendo al camión (clic para dejar de seguir)' : 'Seguir al camión en vivo'}
              aria-label="Seguir al camión">
              <i className="pi pi-compass" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onFitRoute} disabled={!history} title="Ver recorrido completo" aria-label="Ver recorrido completo">
            <i className="pi pi-window-maximize" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed}
            title={collapsed ? 'Mostrar reproductor' : 'Plegar reproductor'} aria-label={collapsed ? 'Mostrar reproductor' : 'Plegar reproductor'}>
            <i className={`pi ${collapsed ? 'pi-chevron-up' : 'pi-chevron-down'}`} aria-hidden="true" />
          </button>
          <button type="button" onClick={onClose} title="Cerrar recorrido y ver todos los camiones" aria-label="Cerrar recorrido">
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </div>
      </header>

      {!collapsed && (
        <>
          <dl className="trip-player__metrics">
            <div><dt>Distancia</dt><dd>{km} km</dd></div>
            <div><dt>Paradas</dt><dd>{trip.cantidadParadas}</dd></div>
            {active
              ? <div><dt>Velocidad</dt><dd>{liveSpeed === null ? '—' : `${liveSpeed} km/h`}</dd></div>
              : <div><dt>Duración</dt><dd>{formatDuration(trip.duracionSegundos)}</dd></div>}
            <div>
              <dt>Cobertura GPS</dt>
              <dd>{Math.round(trip.coberturaGpsPct ?? 0)}%{phoneCoverage && (
                <small title={`El celular cubrió ${phoneCoverage.coveredCuts} de ${phoneCoverage.cuts} cortes`}>
                  {' '}· {Math.round(phoneCoverage.withPhonePct)}% con celular
                </small>
              )}</dd>
            </div>
          </dl>

          {controls}

          {timeline ? (
            <div className="trip-player__track">
              <div className="trip-player__rail" aria-hidden="true">
                <i className="trip-player__progress" style={{ width: `${timelinePercent(timeline, current ?? timeline.start)}%` }} />
                {timeline.gaps.map((gap) => (
                  <i key={gap.from} className="trip-player__gap" style={{
                    left: `${timelinePercent(timeline, gap.from)}%`,
                    width: `${Math.max(0.6, timelinePercent(timeline, gap.to) - timelinePercent(timeline, gap.from))}%`,
                  }} />
                ))}
              </div>
              {timeline.stops.map((stop) => (
                <button key={stop.number} type="button"
                  className={`trip-player__stop ${selectedStop === stop.number ? 'is-selected' : ''}`}
                  style={{ left: `${timelinePercent(timeline, stop.from)}%` }}
                  title={`Parada ${stop.number} · ${clock.format(stop.from)}`} aria-label={`Ir a la parada ${stop.number}`}
                  onClick={() => { seek(stop.from); tripFocus.selectStop(stop.number, 'panel'); }} />
              ))}
              <input type="range" className="trip-player__range" min={timeline.start} max={timeline.end} step={1000}
                value={current ?? timeline.start} aria-label="Momento del recorrido"
                aria-valuetext={current !== null ? clock.format(current) : undefined}
                onChange={(event) => seek(Number(event.target.value))} />
            </div>
          ) : (
            <p className="trip-player__loading" role="status"><i className="pi pi-spin pi-spinner" aria-hidden="true" /> Cargando posiciones GPS…</p>
          )}

          <div className="trip-player__ends">
            <span>{formatTime(trip.fechaInicioUtc)} · Salida</span>
            <span>{active ? 'En curso' : trip.fechaFinUtc ? `${formatTime(trip.fechaFinUtc)} · Retorno` : 'Sin retorno'}</span>
          </div>
        </>
      )}
    </section>
  );
}
