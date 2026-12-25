import type { ReactNode } from "react";
import { useToast } from "./ToastContext";

// Copies a link to the clipboard with success / failure feedback (AGF-S2-10)
type Props = { url: string; successMessage?: string; className: string; icon?: ReactNode };

export default function CopyLinkButton({ url, successMessage = "Link copied", className, icon }: Props) {
    const toast = useToast();

    const copy = async () => {
        try {
            if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
            await navigator.clipboard.writeText(url);
            toast(successMessage);
        } catch {
            toast("Couldn't copy the link. Select it and copy it manually.");
        }
    };

    return (
        <button
            type="button"
            onClick={copy}
            className={className}
        >
            {icon}Copy link
        </button>
    );
}
