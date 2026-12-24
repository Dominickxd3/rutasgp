import { existsSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { archivoApk, infoApk, leerEnlace, paginaDescarga, paginaVencida, RUTA_DESCARGA } from './enlace-apk';
import { requestPath } from '../comun/http/request-path';

const UPDATES_PREFIX = '/rutas-gp-updates/';
const UPDATE_FILE = /^(latest\.json|RUTAS-GP-[1-9][0-9]{0,9}\.apk)$/;

/** Rutas que nunca deben responder con la página de la web. */
function isPageRequest(path: string): boolean {
  return path !== '/api' && !/^\/(api|assets|vehicles)\//.test(path) && !extname(path);
}

/** Sirve la web compilada y las actualizaciones de la app móvil desde la misma API. */
export async function configureWebHost(app: NestFastifyApplication, directory: string): Promise<void> {
  if (!existsSync(join(directory, 'index.html'))) {
    throw new Error('Falta web/dist/index.html. Ejecute npm run build:production.');
  }
  const apkDirectory = process.env.RUTAS_GP_UPDATES_DIR?.trim();

  await app.register(fastifyStatic, {
    root: directory,
    index: false,
    dotfiles: 'deny',
    cacheControl: false,
    setHeaders: (reply, file) => {
      // El enlace temporal ya pidió no guardarse
      if (reply.getHeader('Cache-Control')) return;
      reply.header('Cache-Control', relative(directory, file).startsWith(`assets${sep}`)
        ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });

  app.getHttpAdapter().getInstance().addHook('onRequest', async (request, reply) => {
    const path = requestPath(request.url);
    const reading = request.method === 'GET' || request.method === 'HEAD';

    if (apkDirectory && `${path}/`.startsWith(UPDATES_PREFIX)) {
      const file = path.slice(UPDATES_PREFIX.length);
      if (!reading || !UPDATE_FILE.test(file)) return reply.code(404).send('Not Found');
      if (file.endsWith('.apk')) reply.header('Content-Disposition', `attachment; filename="${file}"`);
      return reply.sendFile(file, apkDirectory);
    }
    if (apkDirectory && `${path}/`.startsWith(RUTA_DESCARGA)) {
      if (!reading) return reply.code(404).send('Not Found');
      reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
      const [token, file, ...rest] = path.slice(RUTA_DESCARGA.length).split('/');
      const link = leerEnlace(token, process.env.AUTH_SECRET?.trim() ?? '');
      const info = link?.vigente && rest.length === 0 ? await infoApk(apkDirectory, link.version).catch(() => null) : null;
      const html = (code: number, page: string) => reply.code(code).type('text/html; charset=utf-8').send(page);
      if (!link || !info) return html(410, paginaVencida());
      if (!file) return html(200, paginaDescarga(token, info, link.vence));
      if (file !== archivoApk(info.version)) return html(410, paginaVencida());
      reply.header('Content-Disposition', `attachment; filename="${file}"`);
      return reply.sendFile(file, apkDirectory, { cacheControl: false });
    }
    if (reading && isPageRequest(path)) return reply.sendFile('index.html');
  });
}
