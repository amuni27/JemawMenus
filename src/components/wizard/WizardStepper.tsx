interface Props {
    steps: { label: string }[];
    current: number;
}

/** AGF-S2-48: the registration steps as a list; the current one is marked and finished ones say so. Styled in auth.css. */
export default function WizardStepper({ steps, current }: Props) {
    return (
        <ol className="au-steps" aria-label="Registration steps">
            {steps.map(({ label }, i) => (
                <li key={label} className={i < current ? "au-done" : undefined} aria-current={i === current ? "step" : undefined}>
                    <b aria-hidden="true">{i + 1}</b>
                    <span><span className="au-sr">Step {i + 1} of {steps.length}: </span>{label}</span>
                    {i < current && <em>Done</em>}
                </li>
            ))}
        </ol>
    );
}
