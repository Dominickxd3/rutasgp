export interface SessionUser {
  username: string;
  /** Como está en el ERP: «Apellidos, Nombres». */
  fullName: string;
  email: string;
  role: string;
  /** false = solo consulta: el servidor rechaza cualquier cambio. */
  canEdit: boolean;
}

/** Lo que ofrece la pantalla de ingreso; null = no configurado en el servidor. */
export interface AccessOptions {
  googleClientId: string | null;
  supportWhatsapp: string | null;
}
