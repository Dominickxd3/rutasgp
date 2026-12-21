/**
 * Límite de intentos del login con usuario y contraseña de la app: 3 fallos
 * seguidos bloquean 10 minutos. Se cuenta por celular (ANDROID_ID, que no cambia
 * al desinstalar e instalar la app) y por usuario, así que no se salta
 * reinstalando la app ni cambiando de celular.
 *
 * Vive en la memoria del servicio: un reinicio del servidor limpia los contadores.
 */
export class LoginAttempts {
  private readonly registros = new Map<string, { fallos: number; bloqueadoHasta: number }>();

  constructor(
    private readonly maxFallos = 3,
    private readonly bloqueoMs = 10 * 60_000,
    private readonly ahora: () => number = Date.now,
  ) {}

  private claves(username: string, deviceId: string | null): string[] {
    const claves = [`u:${username.trim().toLowerCase()}`];
    if (deviceId) claves.push(`d:${deviceId}`);
    return claves;
  }

  /** Milisegundos que faltan para poder intentar de nuevo (0 si no hay bloqueo). */
  esperaRestante(username: string, deviceId: string | null): number {
    const t = this.ahora();
    let espera = 0;
    for (const clave of this.claves(username, deviceId)) {
      const r = this.registros.get(clave);
      if (r && r.bloqueadoHasta > t) espera = Math.max(espera, r.bloqueadoHasta - t);
    }
    return espera;
  }

  /** Registra un fallo y devuelve cuántos intentos quedan antes del bloqueo (0 = bloqueado). */
  registrarFallo(username: string, deviceId: string | null): number {
    const t = this.ahora();
    this.limpiar(t);
    let restantes = this.maxFallos;
    for (const clave of this.claves(username, deviceId)) {
      const r = this.registros.get(clave) ?? { fallos: 0, bloqueadoHasta: 0 };
      if (r.bloqueadoHasta && r.bloqueadoHasta <= t) { r.fallos = 0; r.bloqueadoHasta = 0; }
      r.fallos += 1;
      if (r.fallos >= this.maxFallos) r.bloqueadoHasta = t + this.bloqueoMs;
      this.registros.set(clave, r);
      restantes = Math.min(restantes, Math.max(0, this.maxFallos - r.fallos));
    }
    return restantes;
  }

  registrarExito(username: string, deviceId: string | null): void {
    for (const clave of this.claves(username, deviceId)) this.registros.delete(clave);
  }

  /** Borra los registros vencidos para que el mapa no crezca sin límite. */
  private limpiar(t: number): void {
    if (this.registros.size < 1_000) return;
    for (const [clave, r] of this.registros) {
      if (r.bloqueadoHasta <= t) this.registros.delete(clave);
    }
  }
}
