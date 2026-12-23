/** tomar: leer el punto sin mostrar la ventana. nada: la persona ya eligió «Ahora no». */
export type AlEntrar = 'tomar' | 'pedir' | 'bloqueada' | 'nada';

/** Qué hacer al abrir la web. `yaFunciono`: este navegador ya dio la ubicación alguna vez. */
export function alEntrar(permiso: PermissionState | undefined, despues: boolean, yaFunciono: boolean): AlEntrar {
  if (permiso === 'granted') return 'tomar';
  if (despues) return 'nada';
  if (permiso === 'denied') return 'bloqueada';
  // Con «Permitir esta vez» el permiso caduca: basta el aviso del navegador, sin la ventana delante
  return yaFunciono ? 'tomar' : 'pedir';
}

/** Si la lectura automática falla, solo se explica a quien nunca la ha tenido funcionando ni la ha pospuesto. */
export const explicarFallo = (despues: boolean, yaFunciono: boolean): boolean => !despues && !yaFunciono;
