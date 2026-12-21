import { useState } from 'react';
import { Dialog } from 'primereact/dialog';

import { GEOFENCE_COLORS } from '../configuracion/geofence.config';
import { importLocations } from '../servicios/locations.service';
import type { ImportRow } from '../tipos/location.types';
import { CSV_TEMPLATE, MAX_IMPORT_ROWS, parseLocationsCsv } from '../utilidades/locations-csv';
import { downloadText } from '../utilidades/download';

interface Props {
  visible: boolean;
  zonesOnServer: boolean;
  onHide: () => void;
  onImported: (created: number) => void;
}

/** Importación masiva desde CSV: vista previa, errores por línea y alta en una sola transacción. */
export function ImportLocationsDialog({ visible, zonesOnServer, onHide, onImported }: Props) {
  const [radius, setRadius] = useState(60);
  const [kind, setKind] = useState<'cliente' | 'zona'>('cliente');
  const [fileName, setFileName] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = text === null ? null : parseLocationsCsv(text, radius);
  const rows: ImportRow[] = parsed?.rows ?? [];
  const canImport = !!parsed && rows.length > 0 && rows.length <= MAX_IMPORT_ROWS && !saving;

  const read = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5_000_000) { setError('El archivo pasa de 5 MB.'); return; }
    setError(null);
    setFileName(file.name);
    void file.text().then(setText);
  };

  const close = () => { setText(null); setFileName(null); setError(null); onHide(); };

  const submit = () => {
    setSaving(true);
    setError(null);
    importLocations(rows, kind, GEOFENCE_COLORS[kind])
      .then((result) => { onImported(result.created); close(); })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'No se pudo importar.'))
      .finally(() => setSaving(false));
  };

  return (
    <Dialog header="Importar ubicaciones" visible={visible} onHide={close} className="importar-ubicaciones"
      style={{ width: 'min(560px, 96vw)' }} footer={(
        <div className="importar-ubicaciones__foot">
          <button type="button" className="ubicaciones__tool" onClick={close}>Cancelar</button>
          <button type="button" className="ubicaciones__primary" disabled={!canImport} onClick={submit}>
            {saving ? 'Importando…' : `Importar ${rows.length || ''} ${rows.length === 1 ? 'ubicación' : 'ubicaciones'}`}
          </button>
        </div>
      )}>
      <p className="importar-ubicaciones__intro">
        Sube un archivo CSV con las columnas <code>nombre</code>, <code>latitud</code>, <code>longitud</code> y,
        si quieres, <code>radio_m</code> y <code>cliente_erp</code>.{' '}
        <button type="button" className="importar-ubicaciones__link"
          onClick={() => downloadText('plantilla_ubicaciones.csv', `\uFEFF${CSV_TEMPLATE}`)}>Descargar plantilla</button>
      </p>
      <div className="importar-ubicaciones__mode">
        <i className="pi pi-clone" aria-hidden="true" />
        <span><strong>Agregar a la lista actual</strong><small>No se borra ni se cambia ninguna ubicación existente. Cada fila se crea como un círculo.</small></span>
      </div>

      <label className={`importar-ubicaciones__drop ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); read(event.dataTransfer.files[0]); }}>
        <i className="pi pi-cloud-upload" aria-hidden="true" />
        <span>{fileName ?? <><u>Elige un archivo</u> o arrástralo aquí</>}</span>
        <input type="file" accept=".csv,text/csv" onChange={(event) => read(event.target.files?.[0])} />
      </label>

      <div className="importar-ubicaciones__options">
        <label>Radio por defecto (m)
          <input type="number" min={10} max={20000} step={10} value={radius}
            onChange={(event) => setRadius(Math.max(10, Math.min(20000, Number(event.target.value) || 10)))} />
        </label>
        <label>Importar como
          <select value={kind} onChange={(event) => setKind(event.target.value as 'cliente' | 'zona')}>
            <option value="cliente">Clientes</option>
            <option value="zona" disabled={!zonesOnServer}>Zonas operativas{zonesOnServer ? '' : ' (requiere script 029)'}</option>
          </select>
        </label>
      </div>

      {parsed && (
        <div className="importar-ubicaciones__preview" role="status">
          <strong>{rows.length} {rows.length === 1 ? 'fila válida' : 'filas válidas'}</strong>
          {parsed.errors.length > 0 && <span> · {parsed.errors.length} con errores (no se importan)</span>}
          {parsed.errors.length > 0 && (
            <ul>{parsed.errors.slice(0, 6).map((message) => <li key={message}>{message}</li>)}</ul>
          )}
          {rows.length > 0 && (
            <ul className="importar-ubicaciones__rows">
              {rows.slice(0, 5).map((row) => (
                <li key={row.line}><span>{row.name}</span><small>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)} · {row.radius} m</small></li>
              ))}
              {rows.length > 5 && <li><small>… y {rows.length - 5} más</small></li>}
            </ul>
          )}
        </div>
      )}
      {error && <p className="ubicaciones__error" role="alert">{error}</p>}
    </Dialog>
  );
}
