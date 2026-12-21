import { useState } from 'react';

import { useDismiss } from '../../../compartido/hooks/useDismiss';
import type { MobileDevice } from '../servicios/mobile-devices.service';

export type DeviceAction = 'identity' | 'vehicle' | 'history' | 'accounts' | 'unassign' | 'active';

interface Props {
  device: MobileDevice;
  disabled?: boolean;
  onAction: (action: DeviceAction, device: MobileDevice) => void;
}

/** Menú «…» de un celular; las acciones delicadas van al final y piden confirmación. */
export function DeviceMenu({ device, disabled = false, onAction }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLSpanElement>(open, () => setOpen(false));
  const item = (action: DeviceAction, icon: string, label: string, className?: string) => (
    <button type="button" role="menuitem" className={className} disabled={disabled}
      onClick={() => { setOpen(false); onAction(action, device); }}>
      <i className={`pi ${icon}`} aria-hidden="true" /> {label}
    </button>
  );

  return (
    <span className="celulares__menu" ref={ref}>
      <button type="button" className="celulares__icon-button" aria-haspopup="menu" aria-expanded={open}
        aria-label={`Acciones de ${device.plate ?? device.model ?? device.deviceId}`} onClick={() => setOpen((value) => !value)}>
        <i className="pi pi-ellipsis-h" aria-hidden="true" />
      </button>
      {open && (
        <span className="celulares__menu-list" role="menu">
          {item('identity', 'pi-pencil', 'Editar información')}
          {device.active && item('vehicle', 'pi-truck', device.plate ? 'Cambiar vehículo' : 'Asignar vehículo')}
          {item('history', 'pi-history', 'Historial de asignaciones')}
          {item('accounts', 'pi-google', 'Gestionar cuenta Google')}
          <span className="celulares__menu-separator" role="separator" />
          {device.active && device.plate && item('unassign', 'pi-times-circle', 'Desasignar vehículo', 'is-danger')}
          {device.active
            ? item('active', 'pi-power-off', 'Retirar dispositivo', 'is-danger')
            : item('active', 'pi-power-off', 'Reactivar dispositivo')}
        </span>
      )}
    </span>
  );
}
