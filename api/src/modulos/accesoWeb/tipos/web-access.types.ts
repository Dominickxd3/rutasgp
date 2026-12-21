export interface WebLoginInput {
  username: string;
  password: string;
}

/** Lo que ve la web de la persona que entró. */
export interface WebUser {
  username: string;
  fullName: string;
  email: string;
  role: string;
}

export interface WebAccessOptions {
  /** null = el ingreso con Google no está configurado. */
  googleClientId: string | null;
  /** Número de Sistemas para recuperar la contraseña; null = no se ofrece. */
  supportWhatsapp: string | null;
}
