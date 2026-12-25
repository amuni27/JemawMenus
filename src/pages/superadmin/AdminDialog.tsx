import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import Modal from '../../components/ui/Modal';

// AGF-S2-52: the portal's confirmation dialog. Render it only while it is open: it takes the focus and gives it back.
// AGF-S2-53: `form` is the id of a form among the children; the action then submits it, and so does Enter.

type Props = { title: string; action: string; busyText: string; busy: boolean; disabled?: boolean; wide?: boolean; form?: string; onConfirm: () => void; onClose: () => void; children: ReactNode };

export default function AdminDialog({ title, action, busyText, busy, disabled, wide, form, onConfirm, onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => { if (before instanceof HTMLElement) before.focus(); };
  }, []);
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal open onClose={close} className={wide ? 'sa-modal sa-modal-wide' : 'sa-modal'}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="sa-dialog">
        <header><h2>{title}</h2><button type="button" aria-label="Close" onClick={close} disabled={busy}><X aria-hidden="true" /></button></header>
        {children}
        <footer>
          <button type="button" className="sa-btn" onClick={close} disabled={busy}>Cancel</button>
          <button type={form ? 'submit' : 'button'} form={form} className="sa-btn sa-primary" onClick={form ? undefined : onConfirm} disabled={busy || disabled}>{busy ? busyText : action}</button>
        </footer>
      </div>
    </Modal>
  );
}
