export interface DatosPedido { id: number; numero?: string | null; cliente?: string | null; zona?: string | null }

const escapar = (texto: string) => texto.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const atributo = (nombre: string, valor: string | null | undefined, max: number) => (valor?.trim() ? ` ${nombre}="${escapar(valor.trim().slice(0, max))}"` : '');

/** Lista de pedidos para SQL Server 2014, que no lee JSON. */
export const pedidosXml = (pedidos: DatosPedido[]) => `<pedidos>${pedidos.map(({ id, numero, cliente, zona }) =>
  `<p id="${id}"${atributo('n', numero, 30)}${atributo('c', cliente, 200)}${atributo('z', zona, 120)}/>`).join('')}</pedidos>`;
