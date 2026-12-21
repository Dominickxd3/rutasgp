import { BadRequestException } from '@nestjs/common';

import type { WebLoginInput } from '../tipos/web-access.types';

/** Tab_SYS_Usuarios guarda usuario y contraseña en columnas de 50 caracteres. */
const MAX_LENGTH = 50;

export function parseWebLogin(value: unknown): WebLoginInput {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const password = typeof raw.password === 'string' ? raw.password : '';
  if (!username || !password) throw new BadRequestException('Escribe tu usuario y tu contraseña.');
  if (!/^[A-Za-z0-9._-]+$/.test(username) || username.length > MAX_LENGTH || password.length > MAX_LENGTH) {
    throw new BadRequestException('El usuario o la contraseña no tienen un formato válido.');
  }
  return { username, password };
}

export function parseGoogleLogin(value: unknown): string {
  const token = value && typeof value === 'object' ? (value as { idToken?: unknown }).idToken : undefined;
  if (typeof token !== 'string' || token.length > 8_000 || token.split('.').length !== 3) {
    throw new BadRequestException('Google no devolvió una respuesta válida. Intenta de nuevo.');
  }
  return token;
}
