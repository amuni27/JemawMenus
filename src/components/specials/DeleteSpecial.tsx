import { useId, useRef } from "react";
import { X } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import "../menu/deleteDialog.css";
import { Kind, Place } from "./SpecialRow";
import { nameOf, priceText, repeatText, type AnySpecial } from "./specialsData";

type Props = { special: AnySpecial; /** The price that applies afterwards (D5) */ after: string; busy: boolean; error: string; onClose: () => void; onConfirm: () => void };

/** AGF-S2-61: the confirmation before a special is deleted. Render it only while it is open. */
export default function DeleteSpecial({ special, after, busy, error, onClose, onConfirm }: Props) {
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
                    <h2 id={title}>Delete this special?</h2>
                    <button type="button" aria-label="Close" onClick={close} disabled={busy}><X aria-hidden="true" /></button>
                </div>
                <div className="sp-what"><Kind special={special} /><div><strong>{nameOf(special)}</strong><br /><Place special={special} /><br />{priceText(special)} · {repeatText(special)}</div></div>
                <p>{after} This can't be undone.{(special.status === "ACTIVE" || special.status === "SCHEDULED") && " To stop it for a while, pause it instead."}</p>
                {error && <p role="alert" className="dd-error">Couldn't delete this special. {error}</p>}
                <p role="status" className="dd-status">{busy ? "Deleting…" : ""}</p>
                <div className="dd-actions">
                    <Button type="button" variant="secondary" onClick={close} disabled={busy} autoFocus>Cancel</Button>
                    <Button type="button" variant="danger" onClick={onConfirm} disabled={busy}>{busy ? "Deleting…" : "Delete special"}</Button>
                </div>
            </div>
        </Modal>
    );
}
