import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { passwordChecks } from "../../utils/passwordPolicy";

// AGF-S2-48: form fields of the login and registration pages. The label names the field, and help and errors are read with it.
// The shared ui/Input stays as it is; the owner's pages use it.

type FieldAttributes = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

interface FieldProps {
    label: string;
    error?: string;
    help?: ReactNode;
    children: (attributes: FieldAttributes) => ReactNode;
}

export function Field({ label, error, help, children }: FieldProps) {
    const id = useId();
    const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ");
    return (
        <div>
            <label className="au-label" htmlFor={id}>{label}</label>
            {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
            {help && <div className="au-help" id={`${id}-help`}>{help}</div>}
            {error && <p className="au-error" id={`${id}-error`}>{error}</p>}
        </div>
    );
}

type InputProps = Omit<ComponentProps<"input">, "id"> & Omit<FieldProps, "children">;

export function TextField({ label, error, help, ...input }: InputProps) {
    return <Field label={label} error={error} help={help}>{(attributes) => <input className="au-box" {...input} {...attributes} />}</Field>;
}

export function PasswordField({ label, error, help, ...input }: InputProps) {
    const [shown, setShown] = useState(false);
    return (
        <Field label={label} error={error} help={help}>
            {(attributes) => (
                <span className="au-combo">
                    <input {...input} {...attributes} type={shown ? "text" : "password"} />
                    <button type="button" onClick={() => setShown((s) => !s)}>
                        {shown ? "Hide" : "Show"}<span className="au-sr"> {label.replace(" *", "").toLowerCase()}</span>
                    </button>
                </span>
            )}
        </Field>
    );
}

const RULES = [
    ["minLength", "At least 8 characters"],
    ["lowercase", "One lowercase letter"],
    ["uppercase", "One uppercase letter"],
    ["number", "One number"],
    ["symbol", "One symbol"],
] as const;

export function PasswordRules({ password }: { password: string }) {
    const checks = passwordChecks(password);
    return (
        <ul className="au-rules">
            {RULES.map(([rule, text]) => (
                <li key={rule} className={checks[rule] ? "au-met" : undefined}><span>{checks[rule] ? "✓" : "•"}</span> {text}</li>
            ))}
        </ul>
    );
}
