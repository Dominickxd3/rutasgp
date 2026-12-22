import { useEffect, useRef, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { askConfirmation, notify, notifyError, notifySuccess } from '../../compartido/alertas/alerts.store';
import { preparePhoto } from '../servicios/foto-perfil.service';
import type { UserProfile } from '../tipos/user-profile.types';

interface UserProfileModalProps {
  visible: boolean;
  onHide: () => void;
  profile: UserProfile;
  connectionTime: string;
  sessionStartTime: number;
  /** `photo`: undefined = no cambió; null = quitarla. */
  onSave: (updated: UserProfile, photo?: Blob | null) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function UserProfileModal({
  visible,
  onHide,
  profile,
  connectionTime,
  sessionStartTime,
  onSave,
  onLogout,
}: UserProfileModalProps) {
  const [form, setForm] = useState<UserProfile>(profile);
  const [photo, setPhoto] = useState<Blob | null | undefined>(undefined);
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const avatarUrl = photo === undefined ? profile.avatarUrl : preview;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  // Cada vez que se abre parte de lo guardado: lo cancelado no reaparece
  useEffect(() => {
    if (!visible) return;
    setForm(profile);
    setPhoto(undefined);
    setPreview('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const [leaving, setLeaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Permite volver a elegir el mismo archivo
    e.target.value = '';
    if (!file) return;
    try {
      const prepared = await preparePhoto(file);
      setPhoto(prepared);
      setPreview(URL.createObjectURL(prepared));
    } catch {
      notify({ tone: 'warning', title: 'Ese archivo no sirve', text: 'Solo se aceptan fotos JPG.' });
    }
  };

  const handleRemovePhoto = () => {
    setPhoto(null);
    setPreview('');
  };

  const handleLogout = async () => {
    onHide();
    if (!(await askConfirmation({ title: '¿Cerrar sesión?', text: 'Tendrás que volver a ingresar para ver la flota.',
      confirmLabel: 'Sí, salir' }))) return;
    setLeaving(true);
    try {
      await onLogout();
    } catch {
      notifyError('No se pudo cerrar la sesión', 'Revisa tu conexión e intenta de nuevo.');
      setLeaving(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(form, photo);
      notifySuccess('Perfil guardado');
      onHide();
    } catch (reason) {
      notifyError('No se guardó el perfil', reason instanceof Error ? reason.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const sessionStartFormatted = new Date(sessionStartTime).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const initials = (form.name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');

  return (
    <Dialog
      header="Perfil de Usuario & Configuración"
      visible={visible}
      onHide={onHide}
      className="user-profile-dialog"
      style={{ width: '500px', maxWidth: '95vw' }}
      draggable={false}
      resizable={false}
    >
      <div className="profile-dialog-content">
        {/* Top: Avatar and Profile Photo Edit */}
        <div className="profile-avatar-header">
          <div className="profile-avatar-wrapper">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Foto de perfil"
                className="profile-avatar-img"
              />
            ) : (
              <div className="profile-avatar-fallback">{initials}</div>
            )}
            <span
              className="profile-avatar-status-badge"
              title="Usuario en línea"
              aria-label="En línea"
            />
          </div>

          <div className="profile-avatar-actions">
            <input
              type="file"
              ref={fileInputRef}
              onChange={(event) => void handleFileChange(event)}
              accept=".jpg,.jpeg,image/jpeg"
              style={{ display: 'none' }}
              aria-label="Subir foto de perfil"
            />
            <Button
              type="button"
              label="Cambiar foto"
              icon="pi pi-camera"
              size="small"
              className="p-button-outlined p-button-sm"
              onClick={handleOpenFileInput}
            />
            {avatarUrl && (
              <Button
                type="button"
                label="Quitar"
                icon="pi pi-trash"
                size="small"
                severity="danger"
                className="p-button-text p-button-sm"
                onClick={handleRemovePhoto}
              />
            )}
          </div>
        </div>

        {/* Live Session / Connection Time Box */}
        <div className="profile-session-card">
          <div className="profile-session-row">
            <div className="profile-session-item">
              <span className="profile-session-label">Estado de conexión</span>
              <span className="profile-session-value profile-session-value--online">
                <span className="pulse-dot" /> En línea
              </span>
            </div>

            <div className="profile-session-item">
              <span className="profile-session-label">Tiempo conectado</span>
              <span className="profile-session-value">{connectionTime}</span>
            </div>

            <div className="profile-session-item">
              <span className="profile-session-label">Hora de inicio</span>
              <span className="profile-session-value">{sessionStartFormatted}</span>
            </div>
          </div>
        </div>

        {/* Form Fields */}
        <div className="profile-form-grid">
          <div className="profile-field">
            <label htmlFor="user-name">Nombre completo</label>
            <InputText
              id="user-name"
              value={form.name}
              readOnly
            />
          </div>

          <div className="profile-field">
            <label htmlFor="user-role">Acceso</label>
            <InputText
              id="user-role"
              value={form.role}
              readOnly
            />
          </div>

          <div className="profile-field">
            <label htmlFor="user-email">Correo electrónico</label>
            <InputText
              id="user-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="usuario@gruppecuario.pe"
            />
          </div>

          <div className="profile-field">
            <label htmlFor="user-phone">
              <span>Teléfono / Celular</span>
              <span className="profile-tag-telegram">Para Telegram</span>
            </label>
            <InputText
              id="user-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+51 987 654 321"
            />
            <small className="profile-field-hint">
              <i className="pi pi-send" /> Número requerido para la vinculación con el bot de Telegram y recepción de alertas de ruta.
            </small>
          </div>

          <div className="profile-field">
            <label htmlFor="user-telegram">Usuario de Telegram (opcional)</label>
            <InputText
              id="user-telegram"
              value={form.telegramUser ?? ''}
              onChange={(e) => setForm({ ...form, telegramUser: e.target.value })}
              placeholder="@usuario_telegram"
            />
          </div>
        </div>

        {/* Bottom Actions Row */}
        <div className="profile-dialog-footer">
          <Button
            type="button"
            label={leaving ? 'Cerrando…' : 'Cerrar sesión'}
            disabled={leaving}
            icon="pi pi-sign-out"
            severity="danger"
            className="p-button-outlined p-button-sm"
            onClick={handleLogout}
          />

          <div className="profile-dialog-footer-right">
            <Button
              type="button"
              label="Cancelar"
              icon="pi pi-times"
              className="p-button-text p-button-sm"
              onClick={onHide}
            />
            <Button
              type="button"
              label={saving ? 'Guardando…' : 'Guardar cambios'}
              disabled={saving}
              icon="pi pi-save"
              className="p-button-primary p-button-sm"
              onClick={() => void handleSave()}
            />
          </div>
        </div>
      </div>
    </Dialog>
  );
}

