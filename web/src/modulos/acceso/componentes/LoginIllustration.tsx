import type { ReactNode } from 'react';

const DEEP = '#27272a';
const LINE = '#d4d4d8';
const LIGHT = '#e4e4e7';
const RED = '#d7262e';
const INK = '#09090b';

/** Signos sueltos entre los íconos: [x, y, tipo]. */
const MARKS: Array<[number, number, 'x' | 'o' | '-']> = [
  [272, 116, 'x'], [305, 90, '-'], [440, 88, 'x'], [480, 82, 'o'], [552, 92, '-'], [594, 94, 'o'], [546, 113, 'x'],
  [296, 146, 'o'], [340, 160, 'x'], [456, 144, 'o'], [512, 170, 'x'], [272, 172, '-'], [240, 188, 'o'], [368, 174, 'o'],
  [212, 204, 'x'], [166, 214, '-'], [390, 210, 'o'], [550, 178, 'o'], [604, 218, 'x'], [636, 254, '-'], [210, 260, 'x'],
  [242, 266, 'o'], [368, 230, '-'], [586, 258, 'o'], [208, 318, 'o'], [244, 304, '-'], [376, 290, '-'], [474, 298, 'o'],
  [506, 306, 'x'], [272, 322, 'o'], [304, 336, 'x'], [358, 330, 'o'], [394, 332, 'x'], [166, 350, '-'], [230, 349, 'x'],
  [272, 352, 'o'], [470, 330, 'x'], [656, 338, 'x'], [620, 356, 'o'], [508, 340, '-'], [460, 366, 'x'], [490, 376, 'o'],
  [520, 395, '-'], [588, 386, 'x'], [634, 386, 'o'], [276, 404, '-'], [556, 418, 'o'], [278, 440, 'o'], [518, 426, 'o'],
];

const WAVE = 'q8 -16 17 0 t17 0 t17 0 t17 0 t17 0 t17 0 t17 0 t17 0';

function Mark({ x, y, kind }: { x: number; y: number; kind: 'x' | 'o' | '-' }) {
  if (kind === 'o') return <circle cx={x} cy={y} r="5.5" />;
  return <path d={kind === '-' ? `M${x - 8} ${y} h16` : `M${x - 5} ${y - 5} l10 10 m0 -10 l-10 10`} />;
}

/** Íconos de reparto dibujados solo con línea, al fondo del panel. */
function Icons() {
  return (
    <g fill="none" stroke={LINE} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {MARKS.map(([x, y, kind]) => <Mark key={`${x}-${y}`} x={x} y={y} kind={kind} />)}
      {/* Mapa con recorrido */}
      <path d="M144 100 l32 -12 l34 12 l32 -12 v72 l-32 12 l-34 -12 l-32 12z M176 88 v72 M210 100 v72" />
      {/* Camión */}
      <path d="M324 92 h60 v48 h-60z M384 108 h22 l14 16 v16 h-36z" />
      <circle cx="342" cy="142" r="8" /><circle cx="402" cy="142" r="8" />
      {/* Conversación */}
      <path d="M618 130 a35 32 0 1 1 -10 62 M618 130 a35 32 0 0 0 -10 62 M640 186 l5 11 l-14 -5" />
      <circle cx="602" cy="162" r="5" /><circle cx="618" cy="162" r="5" /><circle cx="634" cy="162" r="5" />
      {/* Reloj */}
      <circle cx="140" cy="280" r="43" /><path d="M140 252 v28 l20 12 M140 237 v6 M140 317 v6 M97 280 h6 M177 280 h6" />
      {/* Celular con ubicación */}
      <rect x="279" y="211" width="61" height="89" rx="7" /><path d="M279 222 h61 M279 288 h61 M304 294 h11" />
      <path d="M310 276 c-4 -8 -14 -14 -14 -25 a14 14 0 0 1 28 0 c0 11 -10 17 -14 25z" /><circle cx="310" cy="251" r="5" />
      {/* Caja */}
      <path d="M422 226 l42 -16 l42 16 v46 l-42 18 l-42 -18z M422 226 l42 17 l42 -17 M464 243 v47 M443 218 l42 17" />
      {/* Ubicación */}
      <path d="M572 334 c-7 -14 -24 -24 -24 -43 a24 24 0 0 1 48 0 c0 19 -17 29 -24 43z" /><circle cx="572" cy="291" r="9" />
      {/* Lista de entregas */}
      <rect x="158" y="386" width="74" height="78" rx="6" />
      <path d="M180 386 v-7 h30 v7 M172 408 l5 5 l9 -10 M196 409 h24 M172 430 l5 5 l9 -10 M196 431 h24 M196 451 h14" />
    </g>
  );
}

/** Recorrido dentro de la pantalla. Las paradas y su avance (%) están también en login-page.scss. */
const ROUTE = 'M160 732 C215 732 225 668 300 668 S385 728 450 728 S520 620 592 620';
const CLIENTS = [{ x: 300, y: 668 }, { x: 450, y: 728 }, { x: 592, y: 620 }];
const PIN = 'M0 0 C-7 -14 -24 -24 -24 -42 A24 24 0 1 1 24 -42 C24 -24 7 -14 0 0Z';

/** Plano de la ciudad: manzanas, avenidas, parque y río. */
function CityMap() {
  return (
    <g clipPath="url(#login-pantalla)">
      <rect x="98" y="504" width="542" height="282" fill="#ececef" />
      <path d="M98 520 Q180 566 262 540 T420 504 H98Z" fill="#dcdce1" />
      <path d="M352 584 h84 q10 0 10 10 v56 q0 10 -10 10 h-84z" fill="#dfe5df" />
      <path d="M204 752 h70 v34 h-70z M604 684 h36 v64 h-36z" fill="#dfe5df" />
      <g fill="none" stroke="#ffffff" strokeLinecap="round">
        <path strokeWidth="9" d="M98 590 H640 M98 692 H640 M196 504 V786 M340 504 V786 M400 504 V786 M494 504 V786 M560 504 V786 M98 640 H340 M494 552 H640 M98 766 H640 M250 590 V786" />
        <path strokeWidth="20" strokeLinejoin="round" d={`M90 732 H160 ${ROUTE.slice(8)} H650`} />
      </g>
    </g>
  );
}

function Pin({ color, children }: { color: string; children: ReactNode }) {
  return <><path d={PIN} fill={color} /><circle cy="-42" r="17" fill="#ffffff" />{children}</>;
}

/** Camión de costado: una llanta atrás y una adelante. */
function Truck() {
  return (
    <g className="login-scene__truck">
      <g className="login-scene__body">
        <rect x="-40" y="-46" width="48" height="37" rx="4" fill="#ffffff" stroke={INK} strokeWidth="2.5" />
        <path d="M-32 -34 H-4 M-32 -26 H-14" stroke={RED} strokeWidth="4" strokeLinecap="round" />
        <path d="M10 -36 H23 Q27 -36 29 -32 L37 -20 V-9 H10Z" fill={DEEP} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M15 -31 H22 Q24 -31 25 -29 L29 -21 H15Z" fill={LIGHT} />
      </g>
      {[-24, 23].map((x) => (
        <g key={x} transform={`translate(${x} -7)`}>
          <circle r="8.5" fill={INK} />
          <g className="login-scene__wheel"><circle r="4" fill={LIGHT} /><path d="M-4 0 H4" stroke={INK} strokeWidth="1.6" /></g>
        </g>
      ))}
    </g>
  );
}

/** Una computadora con el mapa: el camión sale de la sede y entrega a cada cliente. */
export function LoginIllustration() {
  return (
    <svg viewBox="0 0 738 910" className="login-scene" aria-hidden="true">
      <defs><clipPath id="login-pantalla"><rect x="98" y="504" width="542" height="282" rx="10" /></clipPath></defs>
      <Icons />

      {/* Señal en vivo */}
      <g fill="none" stroke={DEEP} strokeWidth="2.6">
        <path d="M553 432 a19 19 0 1 0 11 24" stroke="#a1a1aa" />
        {[545, 580, 615].map((x, index) => (
          <circle key={x} cx={x} cy="450" r="9" className="login-scene__dot" style={{ animationDelay: `${index * 0.25}s` }} />
        ))}
      </g>

      {/* Computadora */}
      <path d="M96 862 H642" stroke={LINE} strokeWidth="2.5" strokeLinecap="round" />
      <path d="M322 800 H416 L426 846 H312Z" fill="#c4c4ca" />
      <rect x="268" y="844" width="202" height="16" rx="8" fill={LINE} />
      <rect x="84" y="490" width="570" height="324" rx="22" fill={INK} />
      <circle cx="369" cy="800" r="4" fill="#52525b" />
      <CityMap />

      {/* Recorrido pendiente y recorrido hecho */}
      <path d={ROUTE} fill="none" stroke="#8e8e98" strokeWidth="5" strokeDasharray="2 10" strokeLinecap="round" />
      <path d={ROUTE} fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" pathLength={100} className="login-scene__route" />

      {/* Sede */}
      <circle cx="160" cy="732" r="7" fill={RED} stroke="#ffffff" strokeWidth="3" />
      <g transform="translate(160 722) scale(1.5)">
        <Pin color={RED}><image href="/logo_gp_icono.png" x="-14" y="-56" width="28" height="28" /></Pin>
      </g>

      {/* Clientes: negros al inicio, verdes cuando el camión entrega */}
      {CLIENTS.map(({ x, y }, index) => (
        <g key={x}>
          <circle cx={x} cy={y} r="6" fill="#ffffff" stroke={DEEP} strokeWidth="3" />
          <g transform={`translate(${x} ${y - 14}) scale(1.15)`}>
            <Pin color={DEEP}>
              <circle cy="-47" r="5" fill={DEEP} /><path d="M-9 -32 a9 8 0 0 1 18 0z" fill={DEEP} />
            </Pin>
            <g className={`login-scene__delivered login-scene__delivered--${index + 1}`}>
              <Pin color="#16a34a">
                <path d="M-8 -42 l6 6 l11 -12" fill="none" stroke="#16a34a" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
              </Pin>
            </g>
          </g>
        </g>
      ))}
      <g fill={INK} stroke="#ffffff" strokeWidth="4" paintOrder="stroke" fontSize="16" fontWeight="700" textAnchor="middle">
        <text x="160" y="764">Sede</text>
        {CLIENTS.map(({ x, y }, index) => <text key={x} x={x} y={y + 32}>Cliente {index + 1}</text>)}
      </g>

      <Truck />

      <g fill="none" stroke="#a1a1aa" strokeWidth="2.6" strokeLinecap="round">
        <path d={`M106 836 ${WAVE}`} className="login-scene__wave" />
        <path d={`M496 836 ${WAVE}`} className="login-scene__wave" />
      </g>
    </svg>
  );
}
