import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Person } from '../tipos/schedule.types';
import { buscarPersonas } from '../utilidades/buscar-personas';

const GAP = 6;

/** Se escribe el nombre y las coincidencias salen al momento. Solo vale una persona de la lista. */
export function PersonPicker({ label, placeholder, people, value, disabled, note, onChange }: {
  label: string; placeholder: string; people: Person[]; value: Person | undefined; disabled: boolean;
  /** Aviso junto al nombre, p. ej. en qué otro camión ya está. */
  note: (person: Person) => string | undefined; onChange: (person: Person | undefined) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // null = se muestra la persona elegida; si no, lo que se está escribiendo
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const found = buscarPersonas(people, text ?? '');

  // `popover`: la lista se ve por encima de la ventana, sin que la recorte el desplazamiento
  useEffect(() => {
    const element = list.current;
    if (!open || !element) return;
    const place = () => {
      const box = input.current!.getBoundingClientRect();
      const below = (window.visualViewport?.height ?? window.innerHeight) - box.bottom;
      const up = below < 200 && box.top > below;
      element.style.left = box.left + 'px';
      element.style.width = box.width + 'px';
      element.style.top = up ? 'auto' : box.bottom + GAP + 'px';
      element.style.bottom = up ? window.innerHeight - box.top + GAP + 'px' : 'auto';
      element.style.maxHeight = Math.min(260, (up ? box.top : below) - 2 * GAP) + 'px';
    };
    place();
    element.showPopover();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      if (element.matches(':popover-open')) element.hidePopover();
    };
  }, [open]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active, open]);

  function close() { setOpen(false); setText(null); }
  function pick(person: Person) { onChange(person); close(); }
  function type(next: string) {
    setText(next);
    setActive(0);
    setOpen(true);
    if (!next.trim()) onChange(undefined);
  }
  function keyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      // Solo se cierra la lista, no la ventana
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (found[active]) pick(found[active]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) setOpen(true);
      else setActive(Math.max(0, Math.min(found.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
    }
  }

  return <label className="dispatch-person">{label}
    <input ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false} aria-expanded={open} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={open && found[active] ? id + '-' + found[active].id : undefined}
      placeholder={placeholder} disabled={disabled} value={text ?? value?.name ?? ''}
      onFocus={event => { event.target.select(); setActive(0); setOpen(true); }} onClick={() => setOpen(true)} onBlur={close}
      onChange={event => type(event.target.value)} onKeyDown={keyDown} />
    <div ref={list} id={id} {...{ popover: 'manual' }} className="dispatch-person__list" role="listbox" aria-label={label}
      // El clic no le quita el foco al campo: si no, la lista se cerraría antes de elegir
      onMouseDown={event => event.preventDefault()}>
      {open && found.map((person, index) => <div key={person.id} id={id + '-' + person.id} role="option" aria-selected={index === active}
        onClick={event => { event.preventDefault(); pick(person); }}>
        <span>{person.name}</span>{note(person) && <small>{note(person)}</small>}</div>)}
      {open && !found.length && <p>Nadie coincide con «{text}».</p>}
    </div>
  </label>;
}
