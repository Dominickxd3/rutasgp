/** «Chosica» o «Chosica y 2 rutas más»: la ruta con más pedidos primero. */
export function resumenRutas(rutas: string[]): string {
  const conteo = new Map<string, number>();
  for (const ruta of rutas) conteo.set(ruta, (conteo.get(ruta) ?? 0) + 1);
  const [principal, ...otras] = [...conteo].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([ruta]) => ruta);
  if (!principal) return 'Sin pedidos';
  return !otras.length ? principal : `${principal} y ${otras.length === 1 ? '1 ruta más' : otras.length + ' rutas más'}`;
}
