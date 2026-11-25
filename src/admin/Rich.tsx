'use client';
// Editor de texto enriquecido sencillo (negrita, cursiva, subtítulo, lista, enlace)
import { useEffect, useRef } from 'react';
import { Icon } from './lib';

const CMDS: [string, React.ReactNode, string][] = [
  ['bold', <b key="b">B</b>, 'Negrita'], ['italic', <i key="i">I</i>, 'Cursiva'], ['formatBlock:h3', 'H3', 'Subtítulo'],
  ['insertUnorderedList', <Icon key="l" name="list" />, 'Lista'], ['link', <Icon key="k" name="link" />, 'Enlace'], ['removeFormat', '⌫', 'Quitar formato'],
];

export function RichEditor({ value, onChange, placeholder = '' }: { value: string; onChange: (html: string) => void; placeholder?: string }) {
  const ed = useRef<HTMLDivElement>(null);
  // El contenido se fija al montar y cuando cambia desde fuera; mientras se escribe, manda el navegador
  useEffect(() => { if (ed.current && ed.current.innerHTML !== value) ed.current.innerHTML = value || ''; }, [value]);
  const emit = () => { const h = ed.current?.innerHTML || ''; onChange(h === '<br>' ? '' : h); };
  const run = (c: string) => {
    ed.current?.focus();
    const [cmd, arg] = c.split(':');
    if (cmd === 'link') { const u = prompt('Dirección del enlace', 'https://'); if (u && u !== 'https://' && /^(https?:|mailto:|\/)/i.test(u)) document.execCommand('createLink', false, u); }
    else document.execCommand(cmd, false, arg ? `<${arg}>` : undefined);
    emit();
  };
  return (
    <div className="rich">
      <div className="rich-bar">{CMDS.map(([c, h, t]) => <button key={c} type="button" title={t} aria-label={t} onMouseDown={(e) => e.preventDefault()} onClick={() => run(c)}>{h}</button>)}</div>
      <div ref={ed} className="rich-ed" contentEditable suppressContentEditableWarning data-placeholder={placeholder} onInput={emit} />
    </div>
  );
}
