/** Identifica esta pestaña ante el servidor, para no avisarle de sus propios cambios. */
export const PESTANA: string = globalThis.crypto?.randomUUID?.() ?? `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
