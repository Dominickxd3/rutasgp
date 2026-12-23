import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';

export interface Ubigeo { departamento: string; provincia: string; distrito: string }

/** Código de Perú en el catálogo de lugares del ERP. */
const PERU = '9589';

/** Distritos del Perú con su provincia y departamento, del catálogo del ERP (solo SELECT). */
export function ubigeosQuery(): string {
  const query = `SELECT RTRIM(d.ds_Nombre) AS departamento, RTRIM(p.ds_Nombre) AS provincia, RTRIM(u.ds_Nombre) AS distrito
    FROM dbGP_2024_GP.dbo.MA001040 u
    INNER JOIN dbGP_2024_GP.dbo.MA001040 p ON p.Id_Pais=u.Id_Pais AND p.Id_Depto=u.Id_Depto AND p.Id_Prov=u.Id_Prov AND p.Id_Dist='00'
    INNER JOIN dbGP_2024_GP.dbo.MA001040 d ON d.Id_Pais=u.Id_Pais AND d.Id_Depto=u.Id_Depto AND d.Id_Prov='00' AND d.Id_Dist='00'
    WHERE u.Id_Pais='${PERU}' AND u.Id_Depto<>'00' AND u.Id_Prov<>'00' AND u.Id_Dist<>'00'`;
  return `SELECT departamento, provincia, distrito
    FROM OPENQUERY(${ERP_LINKED_SERVER}, '${query.replaceAll("'", "''")}') ORDER BY departamento, provincia, distrito`;
}

/** Sin espacios de más, sin filas incompletas ni repetidas. */
export function limpiarUbigeos(filas: Array<{ [K in keyof Ubigeo]: string | null }>): Ubigeo[] {
  const limpio = (texto: string | null) => texto?.replace(/\s+/g, ' ').trim() ?? '';
  const unicos = new Map<string, Ubigeo>();
  for (const fila of filas) {
    const lugar = { departamento: limpio(fila.departamento), provincia: limpio(fila.provincia), distrito: limpio(fila.distrito) };
    if (lugar.departamento && lugar.provincia && lugar.distrito) unicos.set(Object.values(lugar).join('|'), lugar);
  }
  return [...unicos.values()];
}
