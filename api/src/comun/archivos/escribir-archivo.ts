import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Nadie ve un archivo a medias: se escribe con otro nombre y luego se renombra. */
export async function escribirArchivo(destino: string, datos: Buffer): Promise<void> {
  await mkdir(dirname(destino), { recursive: true });
  const temporal = join(dirname(destino), `${randomUUID()}.tmp`);
  try {
    await writeFile(temporal, datos, { flush: true });
    await rename(temporal, destino);
  } catch (error) {
    await rm(temporal, { force: true }).catch(() => undefined);
    throw error;
  }
}
