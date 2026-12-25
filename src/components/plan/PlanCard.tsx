import { Link } from "react-router-dom";
import { CreditCard } from "lucide-react";
import type { OwnerPlanView } from "../../api/planApi";
import { days, planName, statusLabel } from "./planText";

// AGF E4-M4, S2-59: one line on the dashboard about the owner's plan, linking to Subscription & Plans (ONB Phase 1; summary
// only, the controls live there). Hidden unless the backend says plans are visible, and while the plan reminder above the page
// already asks for a choice.

export default function PlanCard({ view, plansHref }: { view: OwnerPlanView | null; plansHref: string }) {
    if (!view?.visible || view.selectionRequired) return null;

    const summary = view.current ? `${planName(view.current.planCode)} · ${statusLabel(view.current.status)}`
        : view.pendingRequest ? `Request for ${planName(view.pendingRequest.planCode)} pending`
        : view.trial ? (view.trial.effectiveStatus === "TRIAL" ? `Free trial: ${days(view.trial.daysLeft)} left` : "Free trial ended")
        : view.setting === "SETTING_1" ? "Free trial, then a paid subscription"
        : "Choose a plan for your restaurant";

    return (
        <section aria-label="Plan" className="db-plan">
            <CreditCard aria-hidden="true" /><span>{summary}</span><Link className="db-link" to={plansHref}>View plans</Link>
        </section>
    );
}
