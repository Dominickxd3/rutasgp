import type { ShapeMode } from '../utilidades/shape-mode';

const SHAPES: Array<{ mode: ShapeMode; label: string; help: string; icon: JSX.Element }> = [
  { mode: 'box', label: 'Rectángulo', icon: <rect x="4" y="4" width="16" height="16" rx="2.5" />,
    help: 'Arrastra una esquina o un lado para cambiar el tamaño: siempre queda como rectángulo.' },
  { mode: 'circle', label: 'Círculo', icon: <circle cx="12" cy="12" r="8.5" />,
    help: 'Arrastra un punto del borde para cambiar el radio.' },
  { mode: 'free', label: 'Polígono', icon: <path d="M12 3.5 20.5 9.8 17.3 19.8H6.7L3.5 9.8Z" />,
    help: 'Arrastra cada esquina por separado; un punto del medio agrega otra esquina.' },
];

export const shapeHelp = (mode: ShapeMode | null) => SHAPES.find((shape) => shape.mode === mode)?.help ?? '';

interface Props {
  /** Forma actual; null = todavía sin dibujar. */
  mode: ShapeMode | null;
  disabled: boolean;
  labelledBy: string;
  onPick: (mode: ShapeMode) => void;
}

/** Las tres formas de delimitar: dibujan una geocerca nueva o cambian la que está abierta. */
export function ShapeTools({ mode, disabled, labelledBy, onPick }: Props) {
  return (
    <div className="geo-options" role="group" aria-labelledby={labelledBy}>
      {SHAPES.map((shape) => (
        <button key={shape.mode} type="button" className="geo-option" aria-pressed={mode === shape.mode} disabled={disabled}
          onClick={() => { if (mode !== shape.mode) onPick(shape.mode); }}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinejoin="round" aria-hidden="true">{shape.icon}</svg>
          {shape.label}
        </button>
      ))}
    </div>
  );
}
