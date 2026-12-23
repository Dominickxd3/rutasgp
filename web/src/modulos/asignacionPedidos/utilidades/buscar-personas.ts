import type { Person } from '../tipos/schedule.types';

const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();

/** Por nombre o apellido, en cualquier orden y sin importar tildes: «quispe ju» encuentra a «Juan Quispe». */
export function buscarPersonas(personas: Person[], texto: string): Person[] {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  return personas.filter(({ name }) => {
    const partes = normalizar(name).split(/\s+/);
    return palabras.every(palabra => partes.some(parte => parte.startsWith(palabra)));
  });
}
