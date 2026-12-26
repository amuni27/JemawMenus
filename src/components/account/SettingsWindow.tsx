import { useEffect, useId, useRef, type ReactNode } from "react";
import { CircleAlert, X } from "lucide-react";
import Modal from "../ui/Modal";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import "../../pages/menus/menuForm.css";
import "./settings.css";

type Props = {
  title: string;
  /** The save button */
  action: string;
  /** What is happening, e.g. "Saving…"; the window can't be closed or sent again until it's over */
  busy?: string;
  disabled?: boolean;
  onSave: () => void;
  onClose: () => void;
  /** A failure that belongs to no single field */
  error?: ReactNode;
  /** Raised after every refused or failed save: the first wrong field, or else the failure, gets the focus */
  attempt: number;
  wide?: boolean;
  /** Something was entered: Escape and a click beside the window don't close it (AGF-S2-61) */
  keep?: boolean;
  children: ReactNode;
};

const stay = () => {};

/** AGF-S2-58: the frame of the Account & Settings windows, and of the Specials windows (AGF-S2-61). Title and buttons stay in view; only the middle scrolls. */
export default function SettingsWindow({ title, action, busy = "", disabled, onSave, onClose, error, attempt, wide, keep, children }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog, !!busy);

  useEffect(() => {
    if (attempt === 0) return;
    (dialog.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? dialog.current?.querySelector<HTMLElement>("[role=alert]"))?.focus();
  }, [attempt]);

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Modal open onClose={keep ? stay : close} className={wide ? "st-modal st-wide" : "st-modal"}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className="st-window">
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" aria-label="Close" onClick={close} disabled={!!busy}><X aria-hidden="true" /></button>
        </header>
        {/* Enter in a field doesn't save, as before */}
        <form noValidate onSubmit={(e) => e.preventDefault()}>
          <div className="st-body">
            {error && <div role="alert" tabIndex={-1} className="mf-failed"><CircleAlert aria-hidden="true" /><p>{error}</p></div>}
            {children}
          </div>
          <footer>
            <button type="button" className="mf-btn" onClick={close} disabled={!!busy}>Cancel</button>
            <button type="button" className="mf-btn mf-save" onClick={onSave} disabled={disabled || !!busy}>{busy || action}</button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}
