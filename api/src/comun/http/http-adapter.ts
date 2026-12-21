import compress from '@fastify/compress';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

/** Motor HTTP de la API. Con `trustProxy` se usa la IP real que envía el balanceador. */
export function createHttpAdapter(trustProxy: boolean): FastifyAdapter {
  const adapter = new FastifyAdapter({
    // Solo se confía en el proxy inmediato (IIS o nginx), no en cabeceras del cliente.
    trustProxy: trustProxy ? (_address, hop) => hop === 0 : false,
    routerOptions: { ignoreTrailingSlash: true },
    // Una inspección cerrada incluye firma e historial de cambios y puede pasar de 1 MB.
    bodyLimit: 4 * 1024 * 1024,
  });

  // Fastify rechaza un envío JSON sin cuerpo; la web y la app móvil sí los usan.
  adapter.getInstance().addHook('onRequest', async ({ raw }) => {
    const length = raw.headers['content-length'];
    if ((length === undefined || length === '0') && !raw.headers['transfer-encoding']) {
      delete raw.headers['content-type'];
    }
  });
  // Fotos del checklist: JPEG directo, sin formulario.
  adapter.getInstance().addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: 6 * 1024 * 1024 },
    (_request, body, done) => done(null, body));
  return adapter;
}

/** Comprime las respuestas de texto; los APK ya vienen comprimidos. */
export async function enableCompression(app: NestFastifyApplication): Promise<void> {
  await app.register(compress, {
    global: true,
    threshold: 1_024,
    encodings: ['gzip', 'identity'],
    customTypes: /^(application\/(json|javascript)|text\/|image\/svg)/,
  });
}
