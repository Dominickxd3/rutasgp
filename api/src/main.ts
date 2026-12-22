import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { resolve } from 'node:path';

import { AppModule } from './app.module';
import { createHttpAdapter, enableCompression } from './comun/http/http-adapter';
import configuration from './configuracion/configuration';
import { configureWebHost } from './servidorWeb/web-host';

function setupSwagger(app: NestFastifyApplication, port: number): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('API de monitoreo de flota')
      .setDescription(
        [
          'Proxy tipado sobre el feed GPS del proveedor.',
          '',
          'Autenticación: envía el header `x-api-key` con la clave que te entregó el',
          'administrador del servicio (también se acepta `Authorization: Bearer <clave>`).',
          '',
          'El endpoint `/api/health` no requiere clave.',
        ].join('\n'),
      )
      .setVersion('1.0.0')
      .addApiKey(
        {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'Clave de acceso entregada por el administrador.',
        },
        'api-key',
      )
      .addTag('fleet', 'Posiciones y estado de las unidades')
      .addTag('history', 'Consulta paginada del historial GPS')
      .addTag('mobile', 'Recepción de posiciones desde celulares corporativos')
      .addTag('geofences', 'Geocercas de sedes y eventos de entrada/salida')
      .addTag('health', 'Estado del servicio')
      .build(),
  );

  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/docs-json',
    swaggerOptions: { persistAuthorization: true },
    customSiteTitle: 'API de flota',
  });

  Logger.log(
    `Documentación interactiva en http://localhost:${port}/api/docs`,
    'Bootstrap',
  );
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // AppModule ya cargó los .env al importarse.
    createHttpAdapter(configuration().trustProxy),
  );
  const config = app.get(ConfigService);

  if (process.env.NODE_ENV === 'production' && !config.get<string>('apiKey')) {
    throw new Error('Defina API_KEY en api/.env.production o en el entorno antes de iniciar producción.');
  }

  app.setGlobalPrefix('api');

  await enableCompression(app);

  app.enableCors({
    origin: (config.get<string>('corsOrigin') ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['x-api-key', 'x-usuario', 'x-pestana', 'authorization', 'content-type', 'accept'],
  });
  app.enableShutdownHooks();
  // Copia iniciada por el balanceador: si este termina, la copia también.
  if (process.send) process.once('disconnect', () => void app.close().finally(() => process.exit(0)));
  if (config.get<boolean>('serveWeb', false)) {
    await configureWebHost(app, resolve(__dirname, '../../web/dist'));
  }

  const port = config.get<number>('port', 3000);

  if (config.get<boolean>('swaggerEnabled', true)) {
    setupSwagger(app, port);
  }

  await app.listen(port, config.get<string>('host', '0.0.0.0'));

  Logger.log(
    `API de flota disponible en http://localhost:${port}/api/fleet/units`,
    'Bootstrap',
  );

}

void bootstrap().catch(error => {
  Logger.error(error instanceof Error ? error.message : String(error), 'Bootstrap');
  // Terminar de verdad, para que el servicio o el balanceador la vuelvan a iniciar.
  process.exit(1);
});
