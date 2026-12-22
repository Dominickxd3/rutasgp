import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';

/** Lo que una cuenta de Google puede hacer en la web, aparte de su rol en la app. */
export type AccesoWeb = 'NO' | 'CONSULTA' | 'ADMIN';
export const ACCESOS_WEB: readonly AccesoWeb[] = ['NO', 'CONSULTA', 'ADMIN'];
/** Desde dónde se pidió entrar o se entró. */
export type OrigenAcceso = 'APP' | 'WEB';

const conColumnas = new WeakSet<DatabaseService>();

/** Si ya se aplicó 037_acceso_web_separado.sql. Sin él, el permiso web sale del rol, como antes. */
export async function hayColumnasWeb(database: DatabaseService): Promise<boolean> {
  if (conColumnas.has(database)) return true;
  const result = await (await database.pool).request().query<{ listas: number }>(`
    SELECT CASE WHEN COL_LENGTH('dbo.GPS_CuentasGoogleMoviles', 'acceso_web') IS NOT NULL
                 AND COL_LENGTH('dbo.GPS_CuentasGoogleMoviles', 'origen') IS NOT NULL
                 AND (OBJECT_ID('dbo.GPS_AuditoriaAccesos', 'U') IS NULL OR COL_LENGTH('dbo.GPS_AuditoriaAccesos', 'origen') IS NOT NULL)
           THEN 1 ELSE 0 END AS listas;`);
  const listas = Number(result.recordset[0]?.listas) === 1;
  if (listas) conColumnas.add(database);
  return listas;
}

/** Permiso web de una fila de GPS_CuentasGoogleMoviles; sin decidir, el que da su rol. */
export function accesoWebSql(tabla: string, columnas: boolean): string {
  const porRol = `CASE WHEN ${tabla}.rol = 'ADMIN' THEN 'ADMIN' ELSE 'NO' END`;
  return columnas ? `COALESCE(${tabla}.acceso_web, ${porRol})` : porRol;
}

/** Permiso que tiene ahora mismo quien entró a la web, o null si ya no puede entrar. */
export async function nivelWeb(database: DatabaseService, usuario: string, google: boolean): Promise<Exclude<AccesoWeb, 'NO'> | null> {
  const consulta = google
    ? `SELECT TOP (1) ${accesoWebSql('c', await hayColumnasWeb(database))} AS nivel
       FROM dbo.GPS_CuentasGoogleMoviles c WHERE c.correo = @usuario AND c.estado = 'APROBADA';`
    : `SELECT TOP (1) 'ADMIN' AS nivel FROM dbo.Tab_SYS_Usuarios
       WHERE User_Logon = @usuario AND User_Estado = '1' AND User_EsAdmin = 1;`;
  const result = await (await database.pool).request()
    .input('usuario', sql.VarChar(150), usuario.slice(0, 150))
    .query<{ nivel: AccesoWeb }>(consulta);
  const nivel = result.recordset[0]?.nivel;
  return nivel === 'ADMIN' || nivel === 'CONSULTA' ? nivel : null;
}
