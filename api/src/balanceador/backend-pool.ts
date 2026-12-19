export interface Backend {
  name: string;
  port: number;
  primary: boolean;
  healthy: boolean;
  active: number;
}

/** Copias de la API y reparto por menor cantidad de peticiones en curso. */
export class BackendPool {
  private turn = 0;

  constructor(readonly backends: Backend[]) {}

  /** Copia que debe atender, o null si ninguna puede. */
  pick(primaryOnly: boolean, tried: ReadonlySet<Backend> = new Set()): Backend | null {
    const ready = this.backends.filter((item) => item.healthy && !tried.has(item) && (!primaryOnly || item.primary));
    if (!ready.length) return null;
    const least = Math.min(...ready.map((item) => item.active));
    const free = ready.filter((item) => item.active === least);
    this.turn += 1;
    return free[this.turn % free.length];
  }
}

export function createPool(copies: number, firstPort: number): BackendPool {
  return new BackendPool(Array.from({ length: copies }, (_, index) => ({
    name: index === 0 ? 'principal' : `copia ${index + 1}`,
    port: firstPort + index,
    primary: index === 0,
    healthy: false,
    active: 0,
  })));
}
