import { SetMetadata } from '@nestjs/common';

export const PARA_CONSULTA_KEY = 'paraConsulta';

/** Escritura que también puede hacer quien entra con «Solo consulta», porque no cambia datos del negocio. */
export const ParaConsulta = () => SetMetadata(PARA_CONSULTA_KEY, true);
