import { GRATIS_AL_MES, type Registro, SERVICIOS, type UsoDia, type UsoServicio } from '../tipos/consumo.types';

const suma = (lista: Registro[], campo: 'consultas' | 'rechazadas') => lista.reduce((total, uno) => total + uno[campo], 0);

/** Lo consultado hoy y en el mes por servicio, y el total de cada día. Los registros llegan del más nuevo al más antiguo. */
export function resumir(registros: Registro[], hoy: string): { services: UsoServicio[]; days: UsoDia[] } {
  const services = SERVICIOS.map((service) => {
    const suyos = registros.filter(({ servicio }) => servicio === service);
    const deHoy = suyos.filter(({ dia }) => dia === hoy);
    return {
      service, today: suma(deHoy, 'consultas'), rejectedToday: suma(deHoy, 'rechazadas'),
      month: suma(suyos.filter(({ dia }) => dia.slice(0, 7) === hoy.slice(0, 7)), 'consultas'), freeMonth: GRATIS_AL_MES[service],
    };
  });
  const days = [...new Set(registros.map(({ dia }) => dia))].map((date) => {
    const suyos = registros.filter(({ dia }) => dia === date);
    return {
      date, total: suma(suyos, 'consultas'), rejected: suma(suyos, 'rechazadas'),
      services: Object.fromEntries(suyos.map(({ servicio, consultas }) => [servicio, consultas])),
    };
  });
  return { services, days };
}
