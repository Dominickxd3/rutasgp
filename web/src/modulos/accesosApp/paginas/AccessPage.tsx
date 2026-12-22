import { useState } from 'react';

import { AccessAccounts } from '../componentes/AccessAccounts';
import { AccessAuditList } from '../componentes/AccessAuditList';
import { ConnectedPeople } from '../componentes/ConnectedPeople';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { loadAccounts, useAccessAccounts } from '../hooks/access-accounts.store';
import { useAccessAudit } from '../hooks/useAccessAudit';
import type { GoogleAccountStatus } from '../servicios/access.service';
import { matches } from '../utilidades/access-format';
import '../../celulares/componentes/celulares.scss';
import '../componentes/accesos.scss';

type View = GoogleAccountStatus | 'AUDITORIA';
const tabs: Array<{ view: View; label: string; empty: string }> = [
  { view: 'PENDIENTE', label: 'Solicitudes', empty: 'No hay solicitudes por revisar. Cuando alguien quiera entrar con Google a la app o a la web, aparecerá aquí.' },
  { view: 'APROBADA', label: 'Usuarios autorizados', empty: 'Ninguna cuenta tiene acceso.' },
  { view: 'RECHAZADA', label: 'Bloqueados', empty: 'No hay personas rechazadas ni bloqueadas. Al desbloquear a alguien, vuelve a Solicitudes para que lo apruebes.' },
  { view: 'AUDITORIA', label: 'Auditoría', empty: '' },
];

export function AccessPage() {
  const { accounts, loading, loaded, error } = useAccessAccounts();
  const audit = useAccessAudit();
  useCambios(['accesos', 'celulares'], () => void audit.reload());
  const [view, setView] = useState<View>('PENDIENTE');
  const [query, setQuery] = useState('');
  const count = (status: GoogleAccountStatus) => accounts.filter((account) => account.status === status).length;
  const pending = count('PENDIENTE');
  const shown = accounts.filter((account) => account.status === view
    && (!query.trim() || matches(query, account.name, account.email, account.plate, account.deviceModel)));

  const cards: Array<{ view: View; label: string; icon: string; value: number | null; tone?: string }> = [
    { view: 'APROBADA', label: 'Autorizados', icon: 'pi-users', value: loaded ? count('APROBADA') : null, tone: 'is-ok' },
    { view: 'RECHAZADA', label: 'Bloqueados', icon: 'pi-ban', value: loaded ? count('RECHAZADA') : null },
    { view: 'AUDITORIA', label: 'Eventos registrados', icon: 'pi-history', value: audit.audit?.total ?? null },
  ];

  return (
    <div className="celulares-page accesos-page">
      <section className="celulares" aria-labelledby="accesos-titulo">
        <header className="accesos__head">
          <span className="accesos__logo" aria-hidden="true"><i className="pi pi-shield" /></span>
          <div>
            <h2 id="accesos-titulo">Gestión de accesos</h2>
            <p>RUTAS GP · Seguridad y permisos</p>
          </div>
          <button type="button" className="celulares__icon-button" aria-label="Actualizar" title="Actualizar" disabled={loading}
            onClick={() => { void loadAccounts(); void audit.reload(); }}>
            <i className={`pi pi-refresh ${loading ? 'pi-spin' : ''}`} aria-hidden="true" />
          </button>
        </header>

        <div className="accesos__cards">
          {cards.map((card) => (
            <button key={card.view} type="button" className={`accesos__card ${card.tone ?? ''}`} onClick={() => setView(card.view)}>
              <i className={`pi ${card.icon}`} aria-hidden="true" />
              <strong>{card.value ?? '–'}</strong>
              <span>{card.label}</span>
            </button>
          ))}
        </div>

        <ConnectedPeople />

        <div className="celulares__tabs" role="tablist" aria-label="Accesos">
          {tabs.map((tab) => (
            <button key={tab.view} type="button" role="tab" aria-selected={view === tab.view} onClick={() => setView(tab.view)}>
              {tab.label}
              {tab.view === 'PENDIENTE' && pending > 0 && <span className="celulares__pending">{pending}</span>}
            </button>
          ))}
        </div>

        {view === 'AUDITORIA' ? <AccessAuditList source={audit} accounts={accounts} /> : (
          <>
            <input type="search" className="accesos__search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre, correo, camión o celular…" aria-label="Buscar por nombre, correo, camión o celular" />
            {error && <p className="celulares__error" role="alert">{error}</p>}
            {!loaded ? !error && <p className="celulares__empty" role="status">Cargando cuentas…</p>
              : <AccessAccounts key={view} accounts={shown} onChanged={() => void audit.reload()}
                  empty={query.trim() ? 'Ninguna cuenta coincide con la búsqueda.' : tabs.find((tab) => tab.view === view)!.empty} />}
          </>
        )}
      </section>
    </div>
  );
}
