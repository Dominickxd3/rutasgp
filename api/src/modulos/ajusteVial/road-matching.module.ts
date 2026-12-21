import { Module } from '@nestjs/common';

import { OsrmService } from './servicios/osrm.service';

/** Ajuste de recorridos a calles. Una sola caché para Historial y Celulares. */
@Module({ providers: [OsrmService], exports: [OsrmService] })
export class RoadMatchingModule {}
