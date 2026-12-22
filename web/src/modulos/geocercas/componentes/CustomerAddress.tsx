import { useEffect, useState } from 'react';

import { fetchCustomerPlaces, type CustomerPlace } from '../servicios/client-geofences.service';

const placeText = (place: CustomerPlace) =>
  [place.direccion, place.distrito].filter(Boolean).join(' · ');

/** Dirección del cliente tal como está en el ERP; lo que falta se dice, no se completa. */
export function CustomerAddress({ customerId }: { customerId: number | null }) {
  const [places, setPlaces] = useState<CustomerPlace[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPlaces(null);
    setFailed(false);
    if (!customerId) return;
    const controller = new AbortController();
    fetchCustomerPlaces(customerId, controller.signal).then(setPlaces).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [customerId]);

  const [main, ...others] = places ?? [];
  const value = (text: string | null | undefined) =>
    text ? <dd>{text}</dd> : <dd className="ubicacion-ficha__missing">Sin registrar</dd>;

  return (
    <section aria-label="Datos del cliente en el ERP">
      <h3>Datos del cliente en el ERP</h3>
      {!customerId ? <p className="ubicacion-ficha__muted">Vincula un cliente del ERP para ver su dirección.</p>
        : failed ? <p className="ubicacion-ficha__muted">No se pudo leer la dirección del ERP en este momento.</p>
          : places === null ? <p className="ubicacion-ficha__muted" role="status">Cargando…</p>
            : (
              <>
                <dl className="ubicacion-ficha__details">
                  <div><dt>Departamento</dt>{value(main?.departamento)}</div>
                  <div><dt>Provincia</dt>{value(main?.provincia)}</div>
                  <div><dt>Distrito</dt>{value(main?.distrito)}</div>
                  <div className="ubicacion-ficha__address"><dt>Dirección</dt>{value(main?.direccion)}</div>
                </dl>
                {others.length > 0 && (
                  <details className="ubicacion-ficha__others">
                    <summary>Otras direcciones ({others.length})</summary>
                    <ul>{others.map((place) => <li key={placeText(place)}>{placeText(place)}</li>)}</ul>
                  </details>
                )}
              </>
            )}
    </section>
  );
}
