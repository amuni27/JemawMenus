import { useId, type ReactNode } from "react";
import { CircleAlert, RotateCcw } from "lucide-react";

// AGF-S2-59: small pieces shared by the dashboard's parts.

export function Box({ title, extra, className = "", children }: { title: string; extra?: ReactNode; className?: string; children: ReactNode }) {
    const id = useId();
    return (
        <section className={`db-s ${className}`} aria-labelledby={id}>
            <header><h3 id={id}>{title}</h3>{extra}</header>
            {children}
        </section>
    );
}

export function Failed({ title, text, onRetry }: { title: string; text?: string; onRetry: () => void }) {
    return (
        <div className="db-fail" role="alert">
            <CircleAlert aria-hidden="true" />
            <div><b>{title}</b>{text && <p>{text}</p>}</div>
            <button type="button" className="db-btn db-sm" onClick={onRetry}><RotateCcw aria-hidden="true" />Try again</button>
        </div>
    );
}

export const Bones = ({ height }: { height: number }) => <div className="db-bones" style={{ height }} aria-hidden="true"><i /><i /><i /></div>;
/** Text for screen readers only, after the words everyone sees */
export const Sr = ({ children }: { children: ReactNode }) => <span className="db-sr"> {children}</span>;
