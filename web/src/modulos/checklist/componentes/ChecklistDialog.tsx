import { useEffect, useRef, useState } from 'react';

import { formatClock, formatMoment } from '../../celulares/utilidades/device-format';
import { checklistPdfUrl, checklistPhotoUrl, fetchChecklist, type ChecklistControl, type ChecklistDetail, type ChecklistSummary } from '../servicios/checklist.service';
import { ChecklistPhoto } from './ChecklistPhoto';
import { DialogHead } from './DialogHead';
import { PhotoViewer } from './PhotoViewer';
import { answerLabel, bySection, failuresFirst, formatDate, isFailure, todayInLima } from '../utilidades/checklist-format';

interface Props { summary: Pick<ChecklistSummary, 'id' | 'plate' | 'date'>; onClose: () => void }

const moment = (value: number | string) => formatMoment(new Date(value).toISOString());
/** Solo la hora si fue el mismo día de la inspección; si no, también la fecha. */
const timeOn = (day: string, at: number) => (todayInLima(at) === day ? formatClock(new Date(at).toISOString()) : moment(at));

function result(failures: ChecklistControl[]) {
  const count = failures.length === 1 ? '1 control presenta observaciones.' : `${failures.length} controles presentan observaciones.`;
  if (failures.some((control) => control.risk)) return { tone: 'is-bad', icon: 'pi-exclamation-triangle', title: 'Riesgo inmediato detectado', text: count };
  if (failures.length) return { tone: 'is-wait', icon: 'pi-exclamation-circle', title: 'Fallas detectadas', text: count };
  return { tone: 'is-ok', icon: 'pi-check-circle', title: 'Inspección conforme', text: 'Ningún control presenta observaciones.' };
}

/** Ventana flotante con el checklist completo: controles, fotos y firmas. */
export function ChecklistDialog({ summary, onClose }: Props) {
  const [detail, setDetail] = useState<ChecklistDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Foto abierta en la ventana flotante. */
  const [photo, setPhoto] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    if (!dialog.current?.open) dialog.current?.showModal();
    fetchChecklist(summary.id).then(
      (loaded) => { if (active) setDetail(loaded); },
      (reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No se pudo leer el checklist.'); },
    );
    return () => { active = false; };
  }, [summary.id]);

  const failures = failuresFirst(detail?.controls ?? []);
  const outcome = result(failures);
  const photos = (detail?.controls ?? []).flatMap((control) => control.photos.filter((item) => item.received)
    .map((item) => ({ id: item.id, url: checklistPhotoUrl(summary.id, item.id),
      question: control.position, control: control.name, criterion: control.criterion, answer: answerLabel[control.answer], failed: isFailure(control) })));
  return (
    <>
    {/* Esc la cierra el navegador; el clic fuera no la cierra, a propósito */}
    {/* Mientras se ven las preguntas la inspección se oculta; al cerrarlas vuelve donde estaba */}
    <dialog ref={dialog} className={`accesos__dialog checklist__dialog ${photo ? 'is-behind' : ''}`} aria-labelledby="checklist-detalle" onClose={onClose}>
      <div className="accesos__panel">
        <DialogHead id="checklist-detalle" plate={summary.plate} onClose={onClose}
          subtitle={`Inspección del ${formatDate(summary.date)}${detail?.departure ? ` · Salida prevista ${detail.departure}` : ''}`} />
        {error && <p className="celulares__error" role="alert">{error}</p>}
        {!detail && !error && <p className="celulares__empty" role="status">Cargando el checklist…</p>}
        {detail && (
          <>
            <div className={`checklist__result ${outcome.tone}`}>
              <i className={`pi ${outcome.icon}`} aria-hidden="true" />
              <div><strong>{outcome.title}</strong><p>{outcome.text}</p></div>
            </div>
            <dl className="checklist__facts">
              <Fact label="Conductor" value={detail.inspector.name}
                note={`DNI ${detail.inspector.dni}${detail.inspector.position && ` · ${detail.inspector.position}`}`} />
              <Fact label="Supervisor" value={detail.conformity?.supervisor ?? 'Pendiente de revisión'} />
              <Fact label="Inicio de inspección" value={timeOn(detail.date, detail.startedAt)} />
              <Fact label="Cierre de inspección" value={timeOn(detail.date, detail.completedAt)} />
              {detail.number > 1 && <Fact label={`Checklist ${detail.number} del día`} value={detail.reason || 'Sin motivo'} />}
            </dl>

            <section className="checklist__section checklist__block">
              <h4>Resultados de inspección</h4>
              {failures.length > 0 && (
                <ul className="checklist__failures">
                  {failures.map((control) => (
                    <li key={control.position}>
                      <strong>{control.name}</strong>
                      <em className={`accesos__tag ${control.risk ? 'is-bad' : 'is-wait'}`}>{control.risk ? 'Riesgo inmediato' : 'Con falla'}</em>
                      <p>{control.detail || 'Sin observación registrada.'}</p>
                      <Gallery id={detail.id} control={control} onOpen={setPhoto} />
                    </li>
                  ))}
                </ul>
              )}
              <details className="checklist__all">
                <summary>Ver los {detail.controls.length} controles revisados</summary>
                {bySection(detail.controls).map((group) => (
                  <section key={group.section}>
                    <h4>{group.section}</h4>
                    <ul>{group.controls.map((control) => <Control key={control.position} id={detail.id} control={control} onOpenPhoto={setPhoto} />)}</ul>
                  </section>
                ))}
              </details>
              {detail.notes && <><h4>Observaciones generales</h4><p>{detail.notes}</p></>}
            </section>

            <section className="checklist__section checklist__block checklist__signatures">
              <div>
                <i className="pi pi-pencil" aria-hidden="true" />
                <div>
                  <h4>Firma del conductor</h4>
                  <Signature strokes={detail.signature} name={detail.inspector.name} />
                </div>
              </div>
              <div>
                <i className="pi pi-user-edit" aria-hidden="true" />
                <div>
                  <h4>Revisión del supervisor</h4>
                  {detail.conformity ? (
                    <><small>{moment(detail.conformity.signedAt)}</small>
                      {detail.conformity.note && <p>{detail.conformity.note}</p>}
                      <Signature strokes={detail.conformity.signature} name={detail.conformity.supervisor} /></>
                  ) : <small>Todavía no hay conformidad registrada</small>}
                </div>
              </div>
            </section>
            <div className="checklist__download">
              <a className="celulares__primary" href={checklistPdfUrl(detail.id)} download><i className="pi pi-download" aria-hidden="true" /> Descargar reporte PDF</a>
            </div>
          </>
        )}
      </div>
    </dialog>
    {/* Fuera del <dialog>: React propaga onClose hacia arriba y cerraría también el checklist */}
    {photo && <PhotoViewer photos={photos} questions={detail?.controls.length ?? 0} current={photo} onChange={setPhoto} onClose={() => setPhoto(null)} />}
    </>
  );
}

const Fact = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div><dt>{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>
);

function Control({ id, control, onOpenPhoto }: { id: string; control: ChecklistControl; onOpenPhoto: (photo: string) => void }) {
  const tone = isFailure(control) ? 'is-bad' : control.answer === 'YES' ? 'is-ok' : '';
  return (
    <li className="checklist__control">
      <span className="checklist__number">{control.position}</span>
      <div>
        <strong>{control.name}</strong>
        {control.criterion && <small>{control.criterion}</small>}
        {control.risk && <em className="accesos__tag is-bad">Riesgo inmediato</em>}
        {control.detail && <p>{control.detail}</p>}
        <Gallery id={id} control={control} onOpen={onOpenPhoto} />
      </div>
      <em className={`accesos__tag ${tone}`}>{answerLabel[control.answer]}</em>
    </li>
  );
}

function Gallery({ id, control, onOpen }: { id: string; control: ChecklistControl; onOpen: (photo: string) => void }) {
  const waiting = control.photos.filter((photo) => !photo.received).length;
  if (!control.photos.length) return null;
  return (
    <div className="checklist__gallery">
      {control.photos.filter((photo) => photo.received).map((photo, index) => (
        <button key={photo.id} type="button" aria-haspopup="dialog" onClick={() => onOpen(photo.id)}>
          <ChecklistPhoto small url={checklistPhotoUrl(id, photo.id)} alt={`Ampliar foto ${index + 1} de ${control.name}`} />
        </button>
      ))}
      {waiting > 0 && <small>{waiting === 1 ? '1 foto aún no llega' : `${waiting} fotos aún no llegan`} del celular</small>}
    </div>
  );
}

function Signature({ strokes, name }: { strokes: number[][][]; name: string }) {
  if (!strokes.length) return <small>Sin firma registrada</small>;
  return (
    <svg viewBox="0 0 210 88" role="img" aria-label={`Firma de ${name}`}>
      {strokes.map((stroke, index) => (
        <polyline key={index} points={stroke.map(([x = 0, y = 0]) => `${x * 210},${y * 88}`).join(' ')} />
      ))}
    </svg>
  );
}
