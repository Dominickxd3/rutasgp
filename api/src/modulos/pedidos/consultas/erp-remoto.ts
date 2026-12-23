/** Servidor vinculado del ERP, solo lectura. */
const ERP = '[10.10.1.3,8670]';

/** Ejecuta la consulta en el ERP. El texto no debe llevar datos sin validar: se inserta tal cual. */
export const enErp = (consulta: string) => `OPENQUERY(${ERP},'${consulta.replaceAll("'", "''")}')`;
