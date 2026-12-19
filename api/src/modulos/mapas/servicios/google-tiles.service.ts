import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { GoogleMapType, MapTile } from '../tipos/map-provider.types';
import { MapUsageService } from './map-usage.service';

const GOOGLE_URL = 'https://tile.googleapis.com';
/** La sesión se renueva antes de vencer para no cortar el mapa a mitad de uso. */
const RENEW_BEFORE_MS = 60 * 60_000;
/** Tras un rechazo de Google no se insiste durante este tiempo. */
const RETRY_AFTER_MS = 60_000;

interface GoogleSession {
  token: string;
  expiresAt: number;
}

/**
 * Sesiones e imágenes de la Map Tiles API de Google. La clave se queda en el
 * servidor. Las imágenes no se guardan aquí: las condiciones de Google no lo permiten.
 */
@Injectable()
export class GoogleTilesService {
  private readonly logger = new Logger(GoogleTilesService.name);
  private readonly sessions = new Map<GoogleMapType, Promise<GoogleSession>>();
  private blockedUntil = 0;

  constructor(
    private readonly config: ConfigService,
    private readonly usage: MapUsageService,
  ) {}

  get configured(): boolean {
    return Boolean(this.key);
  }

  /** false mientras Google rechaza las peticiones (clave inválida, cuota o caída). */
  get healthy(): boolean {
    return Date.now() >= this.blockedUntil;
  }

  async tile(type: GoogleMapType, z: number, x: number, y: number): Promise<MapTile> {
    const session = await this.session(type);
    if (!this.usage.reserve()) {
      throw new HttpException('Se alcanzó el límite de consumo de Google Maps.', 429);
    }
    const response = await this.request(`/v1/2dtiles/${z}/${x}/${y}`, { session: session.token });
    return {
      body: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') ?? 'image/png',
      cacheControl: response.headers.get('cache-control') ?? 'no-store',
    };
  }

  /** Texto de derechos que Google exige mostrar para la zona visible. */
  async attribution(type: GoogleMapType, zoom: number, bounds: Record<'north' | 'south' | 'east' | 'west', number>): Promise<string> {
    const session = await this.session(type);
    const response = await this.request('/tile/v1/viewport', {
      session: session.token,
      zoom: String(zoom),
      ...Object.fromEntries(Object.entries(bounds).map(([side, value]) => [side, String(value)])),
    });
    return ((await response.json()) as { copyright?: string }).copyright ?? '';
  }

  private get key(): string {
    return this.config.get<string>('googleMaps.apiKey', '');
  }

  private async session(type: GoogleMapType): Promise<GoogleSession> {
    if (!this.configured) throw new ServiceUnavailableException('Google Maps no está configurado.');
    const current = this.sessions.get(type);
    if (current) {
      const session = await current;
      if (session.expiresAt - RENEW_BEFORE_MS > Date.now()) return session;
      // Otra petición pudo renovarla mientras tanto.
      if (this.sessions.get(type) !== current) return this.session(type);
    }
    const created = this.createSession(type);
    this.sessions.set(type, created);
    created.catch(() => this.sessions.delete(type));
    return created;
  }

  private async createSession(type: GoogleMapType): Promise<GoogleSession> {
    const response = await this.request('/v1/createSession', {}, { mapType: type, language: 'es-PE', region: 'PE' });
    const data = (await response.json()) as { session: string; expiry: string };
    return { token: data.session, expiresAt: Number(data.expiry) * 1_000 };
  }

  private async request(path: string, params: Record<string, string>, body?: object): Promise<Response> {
    if (!this.healthy) throw new ServiceUnavailableException('Google Maps no está disponible por el momento.');
    let status = 0;
    try {
      const response = await fetch(`${GOOGLE_URL}${path}?${new URLSearchParams({ ...params, key: this.key })}`, {
        signal: AbortSignal.timeout(this.config.get<number>('googleMaps.timeoutMs', 8_000)),
        ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      if (response.ok) return response;
      status = response.status;
    } catch (error) {
      // El mensaje puede llevar la URL con la clave: solo se registra el tipo.
      this.logger.warn(`Google Maps no respondió (${(error as Error).name}).`);
    }
    // 404 = no hay imagen en ese punto; no es una falla del servicio.
    if (status === 404) throw new HttpException('Sin imagen para esta zona.', 404);
    if (status) this.logger.warn(`Google Maps rechazó la petición (HTTP ${status}).`);
    this.sessions.clear();
    this.blockedUntil = Date.now() + RETRY_AFTER_MS;
    throw new ServiceUnavailableException('Google Maps no está disponible por el momento.');
  }
}
