/** El ERP guarda «Apellidos, Nombres»: se muestra «Nombres Apellidos». */
export function displayName(fullName: string): string {
  const [last, first] = fullName.split(',').map((part) => part.trim());
  return first ? `${first} ${last}` : (last ?? '');
}

/** Nombre para saludar: «Ortiz Castillo, Dominick Salim» → «Dominick». */
export function firstName(fullName: string): string {
  const name = displayName(fullName).split(/\s+/)[0] ?? '';
  return name && name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}
