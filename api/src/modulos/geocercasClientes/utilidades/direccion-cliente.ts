import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';

export interface DireccionCliente {
  direccion: string | null;
  distrito: string | null;
  provincia: string | null;
  departamento: string | null;
}

export interface FilaDireccion extends DireccionCliente {
  /** ENTREGA: dirección de entrega registrada; MAESTRO: la de la ficha del cliente. */
  origen: 'ENTREGA' | 'MAESTRO';
}

/**
 * Chachapoyas es el primer distrito de la lista del ERP y queda puesto cuando nadie elige uno:
 * cientos de clientes de Lima lo tienen. Solo se cree si la dirección también lo menciona.
 */
const DISTRITO_POR_DEFECTO = 'CHACHAPOYAS';

/** Direcciones de un cliente en el ERP (solo SELECT): las de entrega y la de su ficha. */
export function direccionesQuery(id: number): string {
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new Error('Cliente inválido.');
  const lugar = (ubigeo: string) => `LEFT JOIN dbGP_2024_GP.dbo.MA001040 u ON u.Id_Ubigeo=${ubigeo}
    LEFT JOIN dbGP_2024_GP.dbo.MA001040 p ON p.Id_Pais=u.Id_Pais AND p.Id_Depto=u.Id_Depto AND p.Id_Prov=u.Id_Prov AND p.Id_Dist='00'
    LEFT JOIN dbGP_2024_GP.dbo.MA001040 d ON d.Id_Pais=u.Id_Pais AND d.Id_Depto=u.Id_Depto AND d.Id_Prov='00' AND d.Id_Dist='00'`;
  const nombres = `CASE WHEN u.Id_Dist<>'00' THEN RTRIM(u.ds_Nombre) END AS distrito,
    CASE WHEN u.Id_Prov<>'00' THEN RTRIM(p.ds_Nombre) END AS provincia, RTRIM(d.ds_Nombre) AS departamento`;
  const query = `SELECT TOP (60) 'ENTREGA' AS origen, e.Ana_DirCod AS orden,
      COALESCE(NULLIF(RTRIM(e.Ana_DirGui),''), RTRIM(e.Ana_DirDes)) AS direccion, ${nombres}
    FROM dbGP_2024_GP.dbo.MA001092 e ${lugar('e.id_Ubigeo')}
    WHERE e.Id_analit=${id} AND e.st_anulado='0'
    UNION ALL
    SELECT 'MAESTRO', 'ZZZ', COALESCE(NULLIF(RTRIM(m.Ana_DirGui),''), NULLIF(RTRIM(m.Ana_DirFac),''), RTRIM(m.ana_direcc1)), ${nombres}
    FROM dbGP_2024_GP.dbo.MA001090 m ${lugar('m.Id_Ubigeo')}
    WHERE m.Id_Analit=${id}`;
  return `SELECT origen, direccion, distrito, provincia, departamento
    FROM OPENQUERY(${ERP_LINKED_SERVER}, '${query.replaceAll("'", "''")}') ORDER BY origen, orden`;
}

const limpiar = (texto: string | null): string | null => texto?.replace(/\s+/g, ' ').trim() || null;

/** Primero las de entrega; la de la ficha solo si no hay ninguna. Sin repetidas ni distritos dudosos. */
export function elegirDirecciones(filas: FilaDireccion[]): DireccionCliente[] {
  const entrega = filas.filter((fila) => fila.origen === 'ENTREGA' && limpiar(fila.direccion));
  const vistas = new Set<string>();
  return (entrega.length ? entrega : filas.filter((fila) => fila.origen === 'MAESTRO')).flatMap((fila) => {
    const direccion = limpiar(fila.direccion);
    const distrito = limpiar(fila.distrito);
    const dudoso = distrito === DISTRITO_POR_DEFECTO && !/CHACHAPOYAS|AMAZONAS/i.test(direccion ?? '');
    const lugar = dudoso
      ? { direccion, distrito: null, provincia: null, departamento: null }
      : { direccion, distrito, provincia: limpiar(fila.provincia), departamento: limpiar(fila.departamento) };
    const clave = (direccion ?? '').toUpperCase();
    if (vistas.has(clave) || !Object.values(lugar).some(Boolean)) return [];
    vistas.add(clave);
    return [lugar];
  });
}
