import { puedeSonar } from '../utilidades/turno-sonido';

/** Compartido entre pestañas: con la web abierta dos veces, el mismo aviso suena una sola vez. */
const TURNO_KEY = 'gp.notificaciones.ultimo-sonido';
const VOLUMEN = 0.16;

let audio: AudioContext | null = null;

/** El navegador solo deja sonar después de que la persona toca la página: se prepara en el primer toque. */
export function prepararSonido(): () => void {
  const activar = () => {
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
    } catch { /* navegador sin audio */ }
  };
  window.addEventListener('pointerdown', activar);
  window.addEventListener('keydown', activar);
  return () => { window.removeEventListener('pointerdown', activar); window.removeEventListener('keydown', activar); };
}

function nota(contexto: AudioContext, frecuencia: number, inicio: number, duracion: number): void {
  const tono = contexto.createOscillator();
  const volumen = contexto.createGain();
  tono.type = 'sine';
  tono.frequency.value = frecuencia;
  volumen.gain.setValueAtTime(0.0001, inicio);
  volumen.gain.exponentialRampToValueAtTime(VOLUMEN, inicio + 0.02);
  volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + duracion);
  tono.connect(volumen).connect(contexto.destination);
  tono.start(inicio);
  tono.stop(inicio + duracion);
}

/** Dos notas cortas, tipo timbre. */
export function tocarTimbre(): void {
  if (audio?.state !== 'running') return;
  nota(audio, 880, audio.currentTime, 0.35);
  nota(audio, 1318.5, audio.currentTime + 0.14, 0.55);
}

export function sonarAviso(): void {
  // Sin permiso para sonar no se toma el turno: otra pestaña quizá sí puede
  if (audio?.state !== 'running') return;
  try {
    if (!puedeSonar(localStorage.getItem(TURNO_KEY), Date.now())) return;
    localStorage.setItem(TURNO_KEY, String(Date.now()));
  } catch { /* sin almacenamiento: suena igual */ }
  tocarTimbre();
}
