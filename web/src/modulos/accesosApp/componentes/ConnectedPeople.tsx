import { useCallback, useEffect, useState } from 'react';

import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { formatClock } from '../../celulares/utilidades/device-format';
import { fetchConnected, type ConnectedPerson } from '../servicios/access.service';

const REFRESH_MS = 30_000;

/** Quién tiene la web abierta ahora. Los ingresos anteriores están en Auditoría. */
export function ConnectedPeople() {
  const [people, setPeople] = useState<ConnectedPerson[]>([]);
  const load = useCallback(() => { fetchConnected().then(setPeople).catch(() => undefined); }, []);
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);
  useCambios(['accesos'], load);

  if (!people.length) return null;
  return (
    <section className="accesos__online" aria-labelledby="accesos-conectados">
      <h3 id="accesos-conectados">En la web ahora ({people.length})</h3>
      <ul>
        {people.map((person) => (
          <li key={person.usuario} title={person.usuario}>
            <i aria-hidden="true" /><strong>{person.nombre}</strong><span>desde las {formatClock(person.desde)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
