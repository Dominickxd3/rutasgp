import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';

/**
 * Consultas al maestro de analíticas del ERP (MA001090). Solo SELECT.
 * OPENQUERY no admite parámetros: del texto buscado solo pasan letras, números y espacios.
 */
const MAX_WORDS = 6;

export function searchWords(text: string): string[] {
  return text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).slice(0, MAX_WORDS);
}

interface SearchColumns { id: string; names: string[]; codes: string[] }

/**
 * Condición de búsqueda de un solo campo: todas las palabras en el nombre (en cualquier orden,
 * sin importar tildes), o el código o RUC que empieza con lo escrito, o el id exacto.
 */
export function customerCondition(text: string, columns: SearchColumns): string | null {
  const words = searchWords(text);
  if (words.join('').length < 3) return null;
  const conditions = columns.names.map((column) =>
    `(${words.map((word) => `${column} COLLATE Latin1_General_CI_AI LIKE N'%${word}%'`).join(' AND ')})`);
  // Muchos códigos del ERP son el DNI o RUC con un signo al final (12345678=, 20601234567*)
  const code = text.trim();
  if (/^[A-Za-z0-9=*/.-]{3,15}$/.test(code)) conditions.push(...columns.codes.map((column) => `${column} LIKE '${code}%'`));
  if (/^\d{3,9}$/.test(code)) conditions.push(`${columns.id}=${Number(code)}`);
  return `(${conditions.join(' OR ')})`;
}

/** Clientes activos del maestro. `since` (AAAAMMDD) limita los pedidos que se miran para ordenar. */
export function customerSearchQuery(text: string, since: string): string | null {
  const condition = customerCondition(text,
    { id: 'm.Id_Analit', names: ['m.Ana_Descri', 'm.Ana_Abrevi'], codes: ['m.Ana_Codigo', 'm.ana_Ruc'] });
  if (!condition) return null;
  if (!/^\d{8}$/.test(since)) throw new Error('Fecha inválida para buscar clientes.');
  return remote(`SELECT TOP (25) m.Id_Analit AS id, RTRIM(m.Ana_Descri) AS nombre, m.CodTipoCliente AS tipo, m.st_anulado AS anulado
    FROM dbGP_2024_GP.dbo.MA001090 m
    LEFT JOIN (SELECT id_analit, MAX(pvt_fecreg) AS ultimo FROM dbGP_2024_GP.dbo.FA001020
      WHERE emp_codigo='003' AND pvt_fecreg>='${since}' AND st_anulado='0' GROUP BY id_analit) p ON p.id_analit=m.Id_Analit
    WHERE m.Ana_EsClien='1' AND m.st_anulado='0' AND ${condition}
    ORDER BY p.ultimo DESC, m.Ana_Descri`);
}

/** Nombre y tipo actuales de clientes ya vinculados (también si luego se anularon). */
export function customersByIdQuery(ids: number[]): string {
  assertIds(ids);
  return remote(`SELECT Id_Analit AS id, RTRIM(Ana_Descri) AS nombre, CodTipoCliente AS tipo, st_anulado AS anulado
    FROM dbGP_2024_GP.dbo.MA001090 WHERE Id_Analit IN (${ids.join(',')})`);
}

/** Estado de clientes ya vinculados: anulado = '1'. */
export function customerStatesQuery(ids: number[]): string {
  assertIds(ids);
  return `SELECT id, anulado FROM OPENQUERY(${ERP_LINKED_SERVER}, '${`SELECT Id_Analit AS id, st_anulado AS anulado
    FROM dbGP_2024_GP.dbo.MA001090 WHERE Id_Analit IN (${ids.join(',')})`.replaceAll("'", "''")}')`;
}

function assertIds(ids: number[]): void {
  if (!ids.length || ids.length > 500 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new Error('Lista de clientes inválida.');
  }
}

function remote(query: string): string {
  return `SELECT id, nombre, tipo, anulado FROM OPENQUERY(${ERP_LINKED_SERVER}, '${query.replaceAll("'", "''")}')`;
}
