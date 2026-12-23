/** Avisos casi simultáneos, o el mismo aviso en otra pestaña, no repiten el timbre. */
const ENTRE_SONIDOS_MS = 5_000;

export function puedeSonar(ultimo: string | null, ahora: number): boolean {
  const pasado = ahora - Number(ultimo ?? 0);
  // Un valor dañado o futuro (cambio de hora del equipo) no debe dejar la web muda
  return !(pasado >= 0 && pasado < ENTRE_SONIDOS_MS);
}
