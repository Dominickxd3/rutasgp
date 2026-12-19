import { Agent, createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import type { Backend, BackendPool } from './backend-pool';
import { needsPrimary } from './routing';

const UPSTREAM_TIMEOUT_MS = 120_000;

function fail(response: ServerResponse, status: number, message: string): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '3' });
  response.end(JSON.stringify({ statusCode: status, message }));
}

/**
 * Servidor que reparte las peticiones. Con `trustProxy` conserva la IP que envía
 * IIS; sin él la reemplaza, para que nadie la falsifique con una cabecera.
 */
export function createBalancer(pool: BackendPool, trustProxy: boolean): Server {
  const keepAlive = new Agent({ keepAlive: true });

  const forward = (request: IncomingMessage, response: ServerResponse, tried: Set<Backend>): void => {
    const reading = request.method === 'GET' || request.method === 'HEAD';
    const backend = pool.pick(needsPrimary(request.method ?? 'GET', request.url ?? '/'), tried);
    if (!backend) {
      fail(response, 503, 'El servicio se está iniciando. Intente de nuevo en unos segundos.');
      return;
    }
    tried.add(backend);
    backend.active += 1;
    let finished = false;
    const release = (): void => {
      if (finished) return;
      finished = true;
      backend.active -= 1;
    };

    const { connection: _connection, 'x-forwarded-for': forwarded, ...headers } = request.headers;
    const upstream = httpRequest({
      host: '127.0.0.1',
      port: backend.port,
      method: request.method,
      path: request.url,
      headers: { ...headers, 'x-forwarded-for': (trustProxy && forwarded) || request.socket.remoteAddress || '' },
      // Una escritura no se puede repetir: usa conexión nueva para no caer en una ya cerrada.
      agent: reading ? keepAlive : false,
      timeout: UPSTREAM_TIMEOUT_MS,
    }, (answer) => {
      const { connection: _hop, 'keep-alive': _keep, ...answerHeaders } = answer.headers;
      response.writeHead(answer.statusCode ?? 502, answerHeaders);
      answer.pipe(response);
      answer.on('error', () => response.destroy());
      answer.on('close', release);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('tiempo agotado')));
    upstream.on('error', (error: NodeJS.ErrnoException) => {
      release();
      if (response.destroyed) return;
      if (error.code === 'ECONNREFUSED') backend.healthy = false;
      if (reading && !response.headersSent) forward(request, response, tried);
      else fail(response, 502, 'La API no completó la petición.');
    });
    response.once('close', () => { if (!response.writableFinished) upstream.destroy(); });

    if (reading) upstream.end();
    else request.pipe(upstream);
  };

  const server = createServer((request, response) => forward(request, response, new Set()));
  server.on('close', () => keepAlive.destroy());
  return server;
}
