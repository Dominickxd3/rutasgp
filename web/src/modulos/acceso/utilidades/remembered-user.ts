const KEY = 'gp.acceso.usuario';

/** Usuario guardado en este navegador con «Recordarme»; nunca la contraseña. */
export function readRememberedUser(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}

export function rememberUser(username: string | null): void {
  try {
    if (username) localStorage.setItem(KEY, username);
    else localStorage.removeItem(KEY);
  } catch { /* sin almacenamiento */ }
}
