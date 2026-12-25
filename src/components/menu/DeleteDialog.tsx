import { useId, useRef } from "react";
import { CircleAlert, X } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import "./deleteDialog.css";

type Props = {
    kind: "menu" | "category" | "dish";
    name: string;
    /** Guests see this menu now */
    live?: boolean;
    busy: boolean;
    error: string;
    onClose: () => void;
    onConfirm: () => void;
};

/** AGF-S2-56: the confirmation before a menu, category or dish is deleted. Render it only while it is open. */
export default function DeleteDialog({ kind, name, live, busy, error, onClose, onConfirm }: Props) {
    const dialog = useRef<HTMLDivElement>(null);
    const title = useId();
    useDialogFocus(dialog, busy);
    const close = () => {
        if (!busy) onClose();
    };

    return (
        <Modal open onClose={close} className="dd-modal">
            <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1} className="dd-box">
                <div className="dd-head">
                    <h2 id={title}>Delete {kind}</h2>
                    <button type="button" aria-label="Close" onClick={close} disabled={busy}><X aria-hidden="true" /></button>
                </div>
                {/* What the backend deletes with it: specials belong to a dish or a category */}
                <p>
                    <strong>{name}</strong>
                    {kind === "menu" ? " and all its categories, dishes and specials" : ", and its special if it has one,"} will be deleted. This can't be undone.
                </p>
                {live && <p className="dd-live"><CircleAlert aria-hidden="true" /><span>This menu is live. Guests will no longer see it.</span></p>}
                {error && <p role="alert" className="dd-error">{error}</p>}
                <p role="status" className="dd-status">{busy ? "Deleting…" : ""}</p>
                <div className="dd-actions">
                    <Button type="button" variant="secondary" onClick={close} disabled={busy} autoFocus>Cancel</Button>
                    <Button type="button" variant="danger" onClick={onConfirm} disabled={busy}>{busy ? "Deleting…" : `Delete ${kind}`}</Button>
                </div>
            </div>
        </Modal>
    );
}
