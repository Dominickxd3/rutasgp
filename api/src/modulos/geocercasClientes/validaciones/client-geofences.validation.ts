import { BadRequestException } from '@nestjs/common';

import { isCustomerClassification, type CustomerClassification } from '../../estilosMapa/utilidades/map-styles';

export interface ClientGeofencePoint { latitude: number; longitude: number }

export type ClientGeofenceGeometry =
  | { shape: 'circle'; latitude: number; longitude: number; radius: number }
  | { shape: 'polygon'; vertices: ClientGeofencePoint[] };

/** cliente = lugar de un cliente (siempre vinculado al ERP); zona = área operativa propia. */
export type LocationKind = 'cliente' | 'zona';

export interface GeofencePlace { departamento: string | null; provincia: string | null; distrito: string | null }

export interface ClientGeofenceInput {
  name: string;
  kind: LocationKind;
  /** null = color automático (el de su categoría en Estilos del mapa). */
  color: string | null;
  clienteId: number | null;
  /** Los demás clientes del mismo lugar (un mercado). Sin valor = no se cambian. */
  otherCustomerIds?: number[];
  /** Clasificación manual: solo cuenta para clientes sin vínculo al ERP. */
  classification: CustomerClassification | null;
  geometry: ClientGeofenceGeometry;
  /** Dirección escrita del lugar. Sin valor = no se cambia. */
  address?: string | null;
  /** Dónde queda. Sin valor = no se cambia. */
  place?: GeofencePlace | null;
}

export interface ClientGeofence extends ClientGeofenceInput {
  id: string;
  /** Clasificación del ERP (ERP_Clientes.tipo_cliente_codigo) del cliente vinculado. */
  erpClassification: CustomerClassification | null;
  updatedAt: string;
}

export const MIN_RADIUS_M = 10;
// Igual al máximo que permite dibujar la web (lib/geo.ts), para no rechazar guardados
export const MAX_RADIUS_M = 20_000;
export const MAX_VERTICES = 200;
export const MAX_OTHER_CUSTOMERS = 100;
export const MAX_ADDRESS = 250;
export const MAX_PLACE = 60;

function otherCustomers(value: unknown, clienteId: number | null): number[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_OTHER_CUSTOMERS
    || value.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new BadRequestException(`La lista de clientes del lugar no es válida (máximo ${MAX_OTHER_CUSTOMERS}).`);
  }
  return [...new Set(value as number[])].filter((id) => id !== clienteId);
}

function shortText(value: unknown, name: string, max: number): string | null | undefined {
  if (value === undefined || value === null) return value;
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : null;
  if (text === null || text.length > max) throw new BadRequestException(`${name}: debe ser un texto de hasta ${max} caracteres.`);
  return text || null;
}

function place(value: unknown): GeofencePlace | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object') throw new BadRequestException('El lugar no es válido.');
  const raw = value as Record<string, unknown>;
  const result = {
    departamento: shortText(raw.departamento, 'Departamento', MAX_PLACE) ?? null,
    provincia: shortText(raw.provincia, 'Provincia', MAX_PLACE) ?? null,
    distrito: shortText(raw.distrito, 'Distrito', MAX_PLACE) ?? null,
  };
  return Object.values(result).some(Boolean) ? result : null;
}

/** Ids generados por la web (UUID) o similares: letras, números y guiones. */
export function parseGeofenceId(value: unknown): string {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new BadRequestException('Id de geocerca no válido.');
  return id;
}

export function parseCustomerId(id: number): number {
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new BadRequestException('Cliente no válido.');
  return id;
}

function coordinate(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new BadRequestException(`${name} fuera de rango.`);
  }
  return value;
}

function point(value: unknown, name: string): ClientGeofencePoint {
  if (!value || typeof value !== 'object') throw new BadRequestException(`${name} no es válido.`);
  const raw = value as Record<string, unknown>;
  const result = {
    latitude: coordinate(raw.latitude, `${name}.latitude`, -90, 90),
    longitude: coordinate(raw.longitude, `${name}.longitude`, -180, 180),
  };
  if (result.latitude === 0 && result.longitude === 0) throw new BadRequestException(`${name} no es válido.`);
  return result;
}

export function parseClientGeofence(value: unknown): ClientGeofenceInput {
  if (!value || typeof value !== 'object') throw new BadRequestException('El cuerpo JSON no es válido.');
  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 150) throw new BadRequestException('El nombre debe tener entre 1 y 150 caracteres.');
  const color = typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : null;
  let clienteId: number | null = null;
  if (raw.clienteId !== undefined && raw.clienteId !== null) {
    if (typeof raw.clienteId !== 'number' || !Number.isSafeInteger(raw.clienteId) || raw.clienteId < 1) {
      throw new BadRequestException('clienteId debe ser un entero positivo.');
    }
    clienteId = raw.clienteId;
  }

  const g = raw.geometry as Record<string, unknown> | undefined;
  if (!g || typeof g !== 'object') throw new BadRequestException('Falta la geometría.');
  let geometry: ClientGeofenceGeometry;
  if (g.shape === 'circle') {
    const center = point(g, 'geometry');
    const radius = coordinate(g.radius, 'geometry.radius', MIN_RADIUS_M, MAX_RADIUS_M);
    geometry = { shape: 'circle', ...center, radius };
  } else if (g.shape === 'polygon') {
    if (!Array.isArray(g.vertices) || g.vertices.length < 3 || g.vertices.length > MAX_VERTICES) {
      throw new BadRequestException(`El polígono debe tener entre 3 y ${MAX_VERTICES} vértices.`);
    }
    geometry = { shape: 'polygon', vertices: g.vertices.map((v, i) => point(v, `geometry.vertices[${i}]`)) };
  } else {
    throw new BadRequestException('geometry.shape debe ser "circle" o "polygon".');
  }
  const kind: LocationKind = raw.kind === 'zona' ? 'zona' : 'cliente';
  if (kind === 'cliente' && clienteId === null) {
    throw new BadRequestException('Una geocerca de cliente debe tener su cliente del ERP: elígelo de la lista.');
  }
  const classification = kind === 'cliente' && isCustomerClassification(raw.classification) ? raw.classification : null;
  const others = kind === 'zona' ? [] : otherCustomers(raw.otherCustomerIds, clienteId);
  const written = shortText(raw.address, 'Dirección', MAX_ADDRESS);
  const located = place(raw.place);
  return { name, kind, color, clienteId: kind === 'zona' ? null : clienteId, classification, geometry,
    ...(others ? { otherCustomerIds: others } : {}), ...(written === undefined ? {} : { address: written }), ...(located === undefined ? {} : { place: located }) };
}
