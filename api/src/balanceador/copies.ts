import { fork, type ChildProcess } from 'node:child_process';

import type { Backend, BackendPool } from './backend-pool';

const HEALTH_INTERVAL_MS = 3_000;
const HEALTH_TIMEOUT_MS = 2_000;
/** Una revisión lenta aislada no saca a una copia que está trabajando. */
const FAILURES_TO_REMOVE = 2;
const MAX_RESTART_DELAY_MS = 30_000;

/** Inicia las copias de la API, vigila su salud y levanta la que se caiga. */
export class CopySupervisor {
  private readonly children = new Map<Backend, ChildProcess>();
  private readonly failures = new Map<Backend, number>();
  private timer: NodeJS.Timeout | null = null;
  private stopping = false;

  constructor(
    private readonly pool: BackendPool,
    private readonly entry: string,
    private readonly log: (message: string) => void,
  ) {}

  start(): void {
    for (const backend of this.pool.backends) this.launch(backend, 1_000);
    this.timer = setInterval(() => void this.checkAll(), HEALTH_INTERVAL_MS);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await Promise.all([...this.children.values()].map((child) => new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      if (child.connected) child.disconnect(); // la copia cierra sus conexiones y termina
      else resolve();
    })));
  }

  async checkAll(): Promise<void> {
    await Promise.all(this.pool.backends.map(async (backend) => {
      const answered = await fetch(`http://127.0.0.1:${backend.port}/api/health`, {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      }).then((response) => response.ok, () => false);
      const failures = answered ? 0 : (this.failures.get(backend) ?? 0) + 1;
      this.failures.set(backend, failures);
      const healthy = answered || (backend.healthy && failures < FAILURES_TO_REMOVE);
      if (healthy !== backend.healthy) this.log(`${backend.name}: ${healthy ? 'lista' : 'no responde'}`);
      backend.healthy = healthy;
    }));
  }

  private launch(backend: Backend, restartDelay: number): void {
    const startedAt = Date.now();
    const child = fork(this.entry, [], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(backend.port),
        TRUST_PROXY: 'true', // la IP real llega desde este balanceador
        // Solo la principal recolecta el GPS: dos a la vez alternarían las confirmaciones de salida.
        ...(backend.primary ? {} : { GPS_COLLECTION_ENABLED: 'false' }),
      },
    });
    this.children.set(backend, child);
    child.once('exit', (code) => {
      backend.healthy = false;
      this.children.delete(backend);
      if (this.stopping) return;
      const delay = Date.now() - startedAt > 60_000 ? 1_000 : restartDelay;
      this.log(`${backend.name}: terminó (código ${code}); se reinicia en ${delay / 1_000} s`);
      setTimeout(() => { if (!this.stopping) this.launch(backend, Math.min(delay * 2, MAX_RESTART_DELAY_MS)); }, delay);
    });
  }
}
