import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { tap, type Observable } from 'rxjs';

import { requestPath } from '../../../comun/http/request-path';
import { CambiosService } from '../servicios/cambios.service';
import { leerPestana, temaDeRuta } from '../utilidades/tema-de-ruta';

interface Peticion { method: string; url: string; headers: Record<string, string | string[] | undefined> }

/** Tras guardar algo, avisa a las demás webs abiertas de qué pantalla deben volver a leer. */
@Injectable()
export class CambiosInterceptor implements NestInterceptor {
  constructor(private readonly cambios: CambiosService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method, url, headers } = context.switchToHttp().getRequest<Peticion>();
    const tema = temaDeRuta(method, requestPath(url));
    if (!tema) return next.handle();
    const avisar = () => this.cambios.publicar({ tema, usuario: null, pestana: leerPestana(headers['x-pestana']) });
    // Un ingreso rechazado también queda en la auditoría
    return next.handle().pipe(tap({ next: avisar, error: () => { if (tema === 'accesos') avisar(); } }));
  }
}
