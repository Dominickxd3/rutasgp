import type { Lugar } from '../tipos/geofence.types';

export interface Ubigeo { departamento: string; provincia: string; distrito: string }

/** Nombres que Google o la gente usan y que en el catálogo del ERP se llaman distinto. */
const OTROS_NOMBRES: Record<string, string> = {
  'cercado de lima': 'lima', 'lima cercado': 'lima', 'ate vitarte': 'ate', surco: 'santiago de surco',
  'lurigancho chosica': 'lurigancho', 'carmen de la legua reynoso': 'carmen de la legua', 'magdalena': 'magdalena del mar', sjl: 'san juan de lurigancho',
};
const MENORES = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);

/** Sin tildes, signos ni código postal: «San Martín de Porres 15102» → «san martin de porres». */
export function clave(texto: string | null | undefined): string {
  const limpio = (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\b\d{5}\b/g, ' ').replace(/^\s*distrito de /, '').replace(/\s+/g, ' ').trim();
  return OTROS_NOMBRES[limpio] ?? limpio;
}

/** «SAN JUAN DE LURIGANCHO» → «San Juan de Lurigancho». */
export function nombrePropio(texto: string): string {
  return texto.toLocaleLowerCase('es').split(' ')
    .map((palabra, indice) => (indice > 0 && MENORES.has(palabra) ? palabra : palabra.charAt(0).toLocaleUpperCase('es') + palabra.slice(1)))
    .join(' ');
}

const esLima = (item: Ubigeo) => clave(item.departamento) === 'lima' && clave(item.provincia) === 'lima';

/** Hay distritos con el mismo nombre en varias regiones: decide lo ya conocido y, si no, Lima. */
function elegir(candidatos: Ubigeo[], pistas: Set<string>): Ubigeo | null {
  const puntos = (item: Ubigeo) => (pistas.has(clave(item.provincia)) ? 2 : 0) + (pistas.has(clave(item.departamento)) ? 2 : 0) + (esLima(item) ? 1 : 0);
  const [primero, segundo] = [...candidatos].sort((a, b) => puntos(b) - puntos(a));
  if (!primero || (segundo && puntos(primero) === puntos(segundo))) return null;
  return primero;
}

/** Departamento, provincia y distrito que ya dice el texto de una dirección, sin consultar a Google. */
export function lugarDeTexto(direccion: string | null | undefined, lista: Ubigeo[]): Lugar | null {
  const crudas = (direccion ?? '').split(/,| - /).map((parte) => parte.trim()).filter(Boolean);
  const partes = crudas.map(clave);
  for (let indice = partes.length - 1; indice >= 0; indice -= 1) {
    // «Lima» y «Callao» a secas pueden ser la ciudad, no el distrito
    if (partes[indice] === 'callao' || (partes[indice] === 'lima' && !/cercado/i.test(crudas[indice]))) continue;
    const pistas = new Set(partes.filter((_, otra) => otra !== indice));
    const hallado = elegir(lista.filter((item) => clave(item.distrito) === partes[indice]), pistas);
    if (hallado) return { ...hallado };
  }
  return null;
}

/**
 * Lugar con los nombres del catálogo. Parte de lo que dio Google y completa lo que falte con el
 * texto de la dirección. Lo que no está en el catálogo se deja como vino.
 */
export function completarLugar(lugar: Lugar | null | undefined, direccion: string | null | undefined, lista: Ubigeo[]): Lugar | null {
  if (lugar?.distrito) {
    const pistas = new Set([clave(lugar.departamento), clave(lugar.provincia)]);
    return elegir(lista.filter((item) => clave(item.distrito) === clave(lugar.distrito)), pistas) ?? lugar;
  }
  const texto = lugarDeTexto(direccion, lista);
  if (texto) return texto;
  return lugar && (lugar.departamento || lugar.provincia) ? lugar : null;
}

/** Opciones de cada lista: las provincias del departamento y los distritos de la provincia elegidos. */
export function opcionesLugar(lugar: Lugar | null, lista: Ubigeo[]): Record<keyof Lugar, string[]> {
  const enDepartamento = lista.filter((item) => clave(item.departamento) === clave(lugar?.departamento));
  const enProvincia = enDepartamento.filter((item) => clave(item.provincia) === clave(lugar?.provincia));
  const unicos = (valores: string[], actual: string | null | undefined) => {
    const lista = [...new Set(valores)].sort((a, b) => a.localeCompare(b, 'es'));
    return actual && !lista.includes(actual) ? [actual, ...lista] : lista;
  };
  return {
    departamento: unicos(lista.map((item) => item.departamento), lugar?.departamento),
    provincia: unicos(enDepartamento.map((item) => item.provincia), lugar?.provincia),
    distrito: unicos(enProvincia.map((item) => item.distrito), lugar?.distrito),
  };
}

/** Al cambiar el departamento o la provincia, lo que dependía de ellos se vuelve a elegir. */
export function cambiarLugar(lugar: Lugar | null, campo: keyof Lugar, valor: string | null): Lugar {
  const actual = lugar ?? { departamento: null, provincia: null, distrito: null };
  if (campo === 'departamento') return { departamento: valor, provincia: null, distrito: null };
  if (campo === 'provincia') return { ...actual, provincia: valor, distrito: null };
  return { ...actual, distrito: valor };
}
