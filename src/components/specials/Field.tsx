import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";

// AGF-S2-61: one field of the Specials windows with its label and message (styles: menuForm.css).

export const FieldError = ({ id, message }: { id: string; message?: string }) =>
    message ? <p id={id} className="mf-error"><CircleAlert aria-hidden="true" /><span>{message}</span></p> : null;

type Input = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };
type Props = { id: string; label: string; optional?: boolean; error?: string; children: (input: Input) => ReactNode };

export default function Field({ id, label, optional, error, children }: Props) {
    return (
        <div className="mf-field">
            <label htmlFor={id}>{label}{optional && <span className="sp-opt"> (optional)</span>}</label>
            {children({ id, ...(error && { "aria-invalid": true, "aria-describedby": `${id}-error` }) })}
            <FieldError id={`${id}-error`} message={error} />
        </div>
    );
}
