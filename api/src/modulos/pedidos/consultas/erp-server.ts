/**
 * Servidor enlazado del ERP que se consulta (solo lectura). Es el mismo que usa
 * dbo.sp_ConsultarGuiasVehiculosERP: el del puerto 1433 es una copia atrasada, y mezclar
 * ambos hacía que las guías recientes no encontraran su conductor.
 */
export const ERP_LINKED_SERVER = '[10.10.1.3,8670]';
