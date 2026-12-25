import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { CircleAlert, Lock } from "lucide-react";
import PhoneInput from "react-phone-number-input";
import "react-phone-number-input/style.css";
import etFlag from "../../assets/flags/et.svg";
import usFlag from "../../assets/flags/us.svg";
import type { CountryCode } from "../../utils/countryRules";

// AGF-S2-58: form fields of the Account & Settings windows. The label names the field, and its error and help are read with it.

type FieldAttributes = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };
type FieldProps = { label: string; error?: string; help?: ReactNode; children: (attributes: FieldAttributes) => ReactNode };

export function Problem({ id, children }: { id: string; children: ReactNode }) {
  return <p className="mf-error"><CircleAlert aria-hidden="true" /><span id={id}>{children}</span></p>;
}

export function Field({ label, error, help, children }: FieldProps) {
  const id = useId();
  const describedBy = [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(" ");
  return (
    <div className="mf-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
      {error && <Problem id={`${id}-error`}>{error}</Problem>}
      {help && <div className="mf-help" id={`${id}-help`}>{help}</div>}
    </div>
  );
}

type Common = Omit<FieldProps, "children">;

export function TextField({ label, error, help, ...input }: Common & Omit<ComponentProps<"input">, "id">) {
  return <Field label={label} error={error} help={help}>{(attributes) => <input {...input} {...attributes} />}</Field>;
}

export function SelectField({ label, error, help, children, ...select }: Common & Omit<ComponentProps<"select">, "id">) {
  return <Field label={label} error={error} help={help}>{(attributes) => <select {...select} {...attributes}>{children}</select>}</Field>;
}

export function PasswordField({ label, error, help, ...input }: Common & Omit<ComponentProps<"input">, "id">) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} error={error} help={help}>
      {(attributes) => (
        <span className="st-combo">
          <input {...input} {...attributes} type={shown ? "text" : "password"} />
          <button type="button" onClick={() => setShown((s) => !s)}>{shown ? "Hide" : "Show"}<span className="mf-sr"> {label.toLowerCase()}</span></button>
        </span>
      )}
    </Field>
  );
}

// The installed flags, so the browser doesn't fetch them from another website (as on the registration page, AGF-S2-48)
const FLAGS = {
  ET: ({ title }: { title: string }) => <img src={etFlag} alt={title} />,
  US: ({ title }: { title: string }) => <img src={usFlag} alt={title} />,
};

export function PhoneField({ label, error, help, countries, value, onChange }: Common & { countries: CountryCode[]; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label} error={error} help={help}>
      {(attributes) => (
        <PhoneInput
          {...attributes}
          flags={FLAGS}
          international
          defaultCountry={countries[0]}
          countries={countries}
          countryCallingCodeEditable={false}
          value={value}
          onChange={(v) => onChange(v || "")}
          autoComplete="tel"
          className="st-combo"
        />
      )}
    </Field>
  );
}

export const FixedNote = () => <p className="st-lock"><Lock aria-hidden="true" />Can't be changed here</p>;

export function FixedValue({ label, value }: { label: string; value: string }) {
  return <div className="st-fixed"><p>{label}</p><p><b>{value}</b></p><FixedNote /></div>;
}
