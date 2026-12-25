import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import Modal from '../../components/ui/Modal';

// AGF-S2-52: the portal's confirmation dialog. Render it only while it is open: it takes the focus and gives it back.

type Props = { title: string; action: string; busyText: string; busy: boolean; disabled?: boolean; onConfirm: () => void; onClose: () => void; children: ReactNode };

export default function AdminDialog({ title, action, busyText, busy, disabled, onConfirm, onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => { if (before instanceof HTMLElement) before.focus(); };
  }, []);
  const close = () => { if (!busy) onClose(); };
  return (
    <Modal open onClose={close} className="sa-modal">
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="sa-dialog">
        <header><h2>{title}</h2><button type="button" aria-label="Close" onClick={close} disabled={busy}><X aria-hidden="true" /></button></header>
        {children}
        <footer>
          <button type="button" className="sa-btn" onClick={close} disabled={busy}>Cancel</button>
          <button type="button" className="sa-btn sa-primary" onClick={onConfirm} disabled={busy || disabled}>{busy ? busyText : action}</button>
        </footer>
      </div>
    </Modal>
  );
}
