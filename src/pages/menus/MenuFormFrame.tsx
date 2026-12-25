import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import "./menuForm.css";

/** AGF-S2-57: title, short explanation and way back, the same for Create and Edit in every state of the page. */
export default function MenuFormFrame({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const { tenantSlug } = useParams();
  return (
      <div className="mf-page">
        <Link to={`/${tenantSlug}/admin/menus`} className="mf-back"><ArrowLeft aria-hidden="true" />Back to Menus</Link>
        <h2>{title}</h2>
        <p className="mf-intro">{text}</p>
        {children}
      </div>
  );
}
