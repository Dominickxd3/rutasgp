import { BadRequestException } from '@nestjs/common';

import type { WebLoginInput, WebPoint } from '../tipos/web-access.types';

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

/** Coordenadas que entrega el navegador. */
export function parseUbicacion(value: unknown): WebPoint {
  const { latitude, longitude, accuracy } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const within = (number: unknown, limit: number): number is number => typeof number === 'number' && Math.abs(number) <= limit;
  if (!within(latitude, 90) || !within(longitude, 180)) throw new BadRequestException('La ubicación no es válida.');
  return { latitude, longitude, accuracyM: within(accuracy, 20_000_000) && accuracy >= 0 ? Math.round(accuracy) : null };
}

/** Sin ubicación no se ingresa a la web. */
export function parseUbicacionDeIngreso(value: unknown): WebPoint {
  const ubicacion = value && typeof value === 'object' ? (value as { ubicacion?: unknown }).ubicacion : undefined;
  if (!ubicacion) throw new BadRequestException('Para ingresar tienes que compartir tu ubicación. Si ya la permitiste, recarga la página.');
  return parseUbicacion(ubicacion);
}

/** Por qué el navegador no dio el punto; así el administrador sabe qué corregir. */
const MOTIVOS = {
  BLOQUEADA: 'la persona tiene bloqueado el permiso en su navegador',
  SIN_ACEPTAR: 'la persona no aceptó compartirla',
  NO_DISPONIBLE: 'el equipo no la pudo obtener (ubicación apagada o sin señal)',
  TIEMPO: 'el equipo tardó demasiado en obtenerla',
} as const;

export function parseMotivo(value: unknown): string | null {
  const motivo = value && typeof value === 'object' ? (value as { motivo?: unknown }).motivo : undefined;
  return typeof motivo === 'string' && Object.hasOwn(MOTIVOS, motivo) ? MOTIVOS[motivo as keyof typeof MOTIVOS] : null;
}

/** Al salir el punto es opcional: si falta o no es válido se sale igual, sin ubicación. */
export function parsePuntoOpcional(value: unknown): WebPoint | null {
  try { return parseUbicacion(value); } catch { return null; }
}
